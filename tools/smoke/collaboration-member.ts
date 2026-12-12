import { randomBytes } from 'node:crypto';
import { getSmokePrisma } from './prisma';
import type { TypedSmokeRuntime } from './runtime';

export async function createCollaborationMember(
  smoke: TypedSmokeRuntime,
  token: string,
  permissionCodes: string[],
) {
  const username = `collab-${randomBytes(6).toString('hex')}`;
  const password = `Oc#6${randomBytes(12).toString('hex')}`;
  const { rbac } = smoke.clients;
  const role = await rbac.createRole(token, {
    code: username,
    name: username,
    dataScope: 'self',
    permissionCodes,
  });
  const db = getSmokePrisma();
  let userId: string | undefined;
  const cleanup = async () => {
    if (userId) await db.user.deleteMany({ where: { id: userId, username } });
    await db.role.deleteMany({ where: { id: role.id, code: role.code } });
  };
  try {
    const account = await rbac.createUser(token, {
      username,
      password,
      displayName: username,
      roleCodes: [role.code],
    });
    userId = account.id;
    const session = await rbac.login({ username, password });
    if (session.status !== 'authenticated')
      throw new Error('Unable to sign in collaboration member');
    return { username, token: session.accessToken, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
