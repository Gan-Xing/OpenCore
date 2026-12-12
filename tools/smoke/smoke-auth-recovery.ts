#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { disconnectSmokePrisma, getSmokePrisma } from './prisma';
import { withRecoveryFixture } from './recovery-fixture';
import {
  assertEqual,
  assertOpenApiPath,
  createTypedSmokeRuntime,
  HttpStatusError,
} from './runtime';

async function main() {
  const { apiPrefix, apiRequest, checkDocs, request, clients } =
    createTypedSmokeRuntime();
  const { rbac } = clients;
  if (checkDocs) {
    const docs = await request(`${apiPrefix}/docs-json`);
    assertOpenApiPath(docs, '/api/auth/password-recovery/request');
    assertOpenApiPath(docs, '/api/auth/password-recovery/confirm');
  }
  await withRecoveryFixture(
    async ({
      email,
      username,
      oldToken,
      password,
      newPassword,
      userId,
      readCode,
    }) => {
      const db = getSmokePrisma();
      const storedHash = async () =>
        (
          await db.user.findUniqueOrThrow({
            where: { id: userId },
            select: { passwordHash: true },
          })
        ).passwordHash;
      const initialHash = await storedHash();
      assertEqual(
        initialHash.startsWith('pbkdf2-sha256$'),
        true,
        'new user credential format',
      );
      // Model a pre-upgrade account in the disposable test database only.
      const legacy = createHash('sha256').update(password).digest('hex');
      await db.user.update({
        where: { id: userId },
        data: { passwordHash: legacy },
      });
      await apiRequest('/auth/login', {
        method: 'POST',
        expected: [401],
        body: { username, password: newPassword },
      });
      assertEqual(
        (await storedHash()) === legacy,
        true,
        'failed sign-in did not modify credentials',
      );
      const migrated = await rbac.login({ username, password });
      assertEqual(migrated.status, 'authenticated', 'legacy sign-in');
      const upgraded = await storedHash();
      assertEqual(
        upgraded.startsWith('pbkdf2-sha256$') && upgraded !== initialHash,
        true,
        'legacy credentials upgraded and re-salted',
      );
      const unknown = await rbac.requestPasswordRecovery({
        email: `missing-${email}`,
      });
      const accepted = await rbac.requestPasswordRecovery({ email });
      assertEqual(accepted.accepted, true, 'recovery request accepted');
      assertEqual(
        JSON.stringify(accepted),
        JSON.stringify(unknown),
        'neutral account response',
      );
      const expired = await readCode();
      await db.user.update({
        where: { id: userId },
        data: { passwordResetExpiresAt: new Date(0) },
      });
      await apiRequest('/auth/password-recovery/confirm', {
        method: 'POST',
        expected: [400],
        body: { email, code: expired, newPassword },
      });
      await rbac.me(oldToken);
      await rbac.requestPasswordRecovery({ email });
      const code = await readCode();
      const confirm = () =>
        rbac.confirmPasswordRecovery({ email, code, newPassword });
      const results = await Promise.allSettled([confirm(), confirm()]);
      assertEqual(
        results.filter(
          (item) => item.status === 'fulfilled' && item.value.accepted,
        ).length,
        1,
        'one successful reset',
      );
      assertEqual(
        results.filter(
          (item) =>
            item.status === 'rejected' &&
            item.reason instanceof HttpStatusError &&
            item.reason.status === 400,
        ).length,
        1,
        'duplicate reset rejected',
      );
      await apiRequest('/auth/password-recovery/confirm', {
        method: 'POST',
        expected: [400],
        body: { email, code, newPassword: password },
      });
      await apiRequest('/auth/me', { token: oldToken, expected: [401] });
      if (migrated.status === 'authenticated')
        await apiRequest('/auth/me', {
          token: migrated.accessToken,
          expected: [401],
        });
      assertEqual(
        (await storedHash()).startsWith('pbkdf2-sha256$'),
        true,
        'recovery credential format',
      );
      await apiRequest('/auth/login', {
        method: 'POST',
        expected: [401],
        body: { username, password },
      });
      const current = await rbac.login({ username, password: newPassword });
      assertEqual(current.status, 'authenticated', 'login with new password');
      console.log(
        'Password recovery passed: legacy upgrade, SMTP, expiry, concurrent consumption, replay, invalidated sessions, sign-in.',
      );
    },
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(disconnectSmokePrisma);
