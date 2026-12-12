import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { getSmokePrisma } from './prisma';
import { createTypedSmokeRuntime } from './runtime';
import { startSmokeSmtpServer } from './smtp';

type RecoveryFixture = {
  email: string;
  username: string;
  password: string;
  newPassword: string;
  userId: string;
  oldToken: string;
  readCode: () => Promise<string>;
};

export async function withRecoveryFixture(
  run: (fixture: RecoveryFixture) => Promise<void>,
) {
  const port = Number(process.env.OPENCORE_RECOVERY_SMTP_PORT);
  if (
    !Number.isInteger(port) ||
    port < 1025 ||
    port > 65535 ||
    process.env.OPENCORE_RECOVERY_SMTP_HOST !== '127.0.0.1' ||
    process.env.OPENCORE_RECOVERY_SMTP_TLS !== 'plain'
  ) {
    throw new Error(
      'Set the recovery SMTP host to 127.0.0.1, TLS mode plain, and a free local port on both the isolated API and the smoke runner.',
    );
  }
  const smoke = createTypedSmokeRuntime();
  const db = getSmokePrisma();
  const admin = await smoke.login();
  const { rbac } = smoke.clients;
  const username = `recovery_${randomBytes(6).toString('hex')}`;
  const email = `${username}@example.test`;
  const password = randomBytes(18).toString('base64url');
  const newPassword = randomBytes(18).toString('base64url');
  const inbox = await startSmokeSmtpServer({
    port,
    username: process.env.OPENCORE_RECOVERY_SMTP_USERNAME,
    password: process.env.OPENCORE_RECOVERY_SMTP_PASSWORD,
  });
  let userId: string | undefined;
  try {
    const user = await rbac.createUser(admin.accessToken, {
      username,
      displayName: 'Recovery smoke',
      password,
      email,
      roleCodes: ['viewer'],
      enabled: true,
    });
    userId = user.id;
    const old = await rbac.login({ username, password, tenantCode: 'root' });
    if (old.status !== 'authenticated')
      throw new Error('Expected root session');
    await run({
      email,
      username,
      password,
      newPassword,
      userId,
      oldToken: old.accessToken,
      readCode: async () => {
        const deadline = Date.now() + smoke.timeoutMs;
        while (Date.now() < deadline) {
          const mail = inbox.messages.shift();
          if (!mail) {
            await delay(60);
            continue;
          }
          if (!mail.includes(`To: ${email}\n`))
            throw new Error('Unexpected mailbox');
          const [headers, ...parts] = mail.split('\n\n');
          let body = parts.join('\n\n');
          if (/content-transfer-encoding: base64/i.test(headers)) {
            body = Buffer.from(body, 'base64').toString('utf8');
          }
          const code = body.match(/^[\w-]{24}$/mu)?.[0];
          if (!code) throw new Error('Missing recovery code in email');
          return code;
        }
        throw new Error(
          'Recovery email did not arrive in the isolated SMTP inbox',
        );
      },
    });
  } finally {
    await inbox.close();
    if (userId) {
      await db.$transaction([
        db.onlineUserSession.deleteMany({ where: { username } }),
        db.loginLockout.deleteMany({ where: { username } }),
        db.user.deleteMany({ where: { id: userId, username } }),
      ]);
    }
    await rbac.logout(admin.accessToken);
  }
}
