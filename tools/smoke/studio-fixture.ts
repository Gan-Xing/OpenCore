import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { createStudioClient } from '@opencore/sdk';
import { disconnectSmokePrisma, getSmokePrisma } from './prisma';
import {
  assertString,
  createTypedSmokeRuntime,
  HttpStatusError,
} from './runtime';

export const smoke = createTypedSmokeRuntime();
export const studio = createStudioClient(smoke.apiRequest);
const { tenancy, rbac } = smoke.clients;

export function expectStatus(request: Promise<unknown>, status: number) {
  return assert.rejects(request, (e: unknown) => {
    if (!(e instanceof HttpStatusError)) throw e;
    assert.equal(
      e.status,
      status,
      `${e.message.split(': ')[0]}, expected ${status}`,
    );
    return true;
  });
}

function requireDisposableHost() {
  assert.equal(
    process.env.OPENCORE_STUDIO_DISPOSABLE,
    'true',
    'Studio creates test tenants. Set OPENCORE_STUDIO_DISPOSABLE=true only for an isolated fixture.',
  );
  assert.notEqual(process.env.NODE_ENV, 'production');
  const local = ['127.0.0.1', '[::1]', 'localhost'];
  const api = new URL(smoke.baseUrl);
  assert.ok(
    local.includes(api.hostname) && ['http:', 'https:'].includes(api.protocol),
    'Studio smoke requires a loopback API.',
  );
  assert.equal(api.pathname, '/');
  assert.ok(!api.search && !api.hash && !api.username && !api.password);
  assert.equal(smoke.apiPrefix, '/api');
  const db = new URL(assertString(process.env.DATABASE_URL, 'DATABASE_URL'));
  assert.ok(
    local.includes(db.hostname) &&
      !db.searchParams.has('host') &&
      ['postgres:', 'postgresql:'].includes(db.protocol),
    'Studio smoke requires a loopback PostgreSQL database.',
  );
}

export type StudioActor = {
  id: string;
  displayName: string;
  username: string;
  token: string;
};
export type StudioActors = {
  owner: StudioActor;
  maker: StudioActor;
  observer: StudioActor;
  reviewer: StudioActor;
  other: StudioActor;
};

// All setup goes through the public API. Direct database access is only used
// to match the local instance before proceeding, then to remove this run's rows.
export async function withTestCompanies(
  runChecks: (c: {
    owner: StudioActor;
    other: StudioActor;
    password: string;
    employee: (
      owner: StudioActor,
      role: string,
      actions: string[],
    ) => Promise<StudioActor>;
    signIn: (username: string) => Promise<StudioActor>;
  }) => Promise<void>,
) {
  requireDisposableHost();
  const run = randomBytes(6).toString('hex');
  const password = randomBytes(24).toString('base64url');
  const tenants: { id: string; code: string }[] = [];
  const users: { id: string; username: string }[] = [];
  const db = getSmokePrisma();
  async function signIn(username: string) {
    const session = await rbac.login({ username, password });
    assert.equal(session.status, 'authenticated');
    return {
      id: session.user.id,
      displayName: session.user.displayName,
      username,
      token: session.accessToken,
    };
  }
  async function company(platform: string, name: string) {
    const code = 'studio-' + name + '-' + run;
    const username = 'owner-' + code;
    const created = await tenancy.createTenant(platform, {
      code,
      slug: code,
      name: code,
      planCode: 'system.full',
      accountLimit: 8,
      owner: { username, password, displayName: 'Owner ' + name },
    });
    const where = { id: created.id, code };
    assert.equal(
      await db.tenant.count({ where }),
      1,
      'The API and fixture database must match.',
    );
    tenants.push(where);
    // Register the generated owner before trying the very first login, so a
    // failed login does not leave the global user behind after tenant cleanup.
    const membership = await db.tenantMembership.findFirstOrThrow({
      where: { tenantId: created.id, isOwner: true, user: { username } },
      select: { userId: true },
    });
    users.push({ id: membership.userId, username });
    const owner = await signIn(username);
    assert.equal(owner.id, membership.userId);
    assert.equal((await studio.catalog(owner.token)).userId, owner.id);
    return owner;
  }

  async function employee(owner: StudioActor, role: string, actions: string[]) {
    const username = role + '-' + run;
    await rbac.createRole(owner.token, {
      name: 'Studio ' + role,
      code: role,
      dataScope: 'all',
      permissionCodes: actions,
    });
    const user = await rbac.createUser(owner.token, {
      username,
      displayName: role,
      password,
      roleCodes: [role],
    });
    users.push({ id: user.id, username });
    return signIn(username);
  }

  try {
    await smoke.apiRequest('/tools/studio/catalog', { expected: [401] });
    const { accessToken } = await smoke.login();
    const owner = await company(accessToken, 'a');
    const other = await company(accessToken, 'b');
    await runChecks({ owner, other, password, employee, signIn });
  } finally {
    try {
      await db.$transaction(async (tx) => {
        if (tenants.length)
          await tx.tenant.deleteMany({ where: { OR: tenants } });
        if (users.length) await tx.user.deleteMany({ where: { OR: users } });
      });
    } finally {
      await disconnectSmokePrisma();
    }
  }
}

export async function withStudioActors(
  verify: (
    actors: StudioActors,
    password: string,
    employee: (
      owner: StudioActor,
      role: string,
      actions: string[],
    ) => Promise<StudioActor>,
  ) => Promise<void>,
) {
  return withTestCompanies(
    async ({ owner, other, password, employee: createEmployee, signIn }) => {
      const employee = (
        company: StudioActor,
        role: string,
        actions: string[],
      ) =>
        createEmployee(
          company,
          role,
          actions.map((action) => 'tool:studio:' + action),
        );
      const maker = await employee(owner, 'maker', [
        'read',
        'create',
        'update',
        'delete',
        'export',
        'import',
      ]);
      // The observer has endpoint permission to create. Module-level write
      // restrictions must still be enforced by the server.
      const observer = await employee(owner, 'observer', ['read', 'create']);
      const reviewer = await employee(owner, 'reviewer', ['read', 'assign']);
      await verify(
        { owner, other, maker, observer, reviewer },
        password,
        employee,
      );
      await rbac.assignUserRoles(owner.token, maker.id, {
        roleCodes: ['employee'],
      });
      await expectStatus(studio.catalog(maker.token), 401);
      const fresh = await signIn(maker.username);
      await expectStatus(studio.catalog(fresh.token), 403);
    },
  );
}
