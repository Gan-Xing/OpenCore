#!/usr/bin/env node
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { assertString, createTypedSmokeRuntime } from './runtime';

const smoke = createTypedSmokeRuntime();
const { rbac, system, tenancy } = smoke.clients;
const run = randomBytes(6).toString('hex');
const password = randomBytes(18).toString('hex');
const planCode = `opening.${run}`;
const companyCodes = [`a-${run}`, `b-${run}`];
const usernames: string[] = [];

async function signIn(username: string, tenantCode?: string) {
  const login = await rbac.login({ username, password, tenantCode });
  assert.equal(login.status, 'authenticated');
  return login;
}

async function openCompany(platformToken: string, index: number) {
  const code = companyCodes[index];
  const owner = {
    username: `owner-${code}`,
    displayName: `Owner ${index}`,
    password,
  };
  const employee = {
    username: `employee-${code}`,
    displayName: `Employee ${index}`,
    password,
    roleCodes: ['employee'],
  };
  const request = {
    code,
    slug: code,
    name: `Company ${code}`,
    planCode: index === 0 ? planCode : 'system.full',
    accountLimit: 4,
    owner,
  };
  usernames.push(owner.username, employee.username);
  if (index === 1) {
    const failed = await smoke.apiRequest('/core/tenancy/tenants', {
      token: platformToken,
      method: 'POST',
      expected: [400],
      body: { ...request, owner: { ...owner, username: usernames[0] } },
    });
    assert.match(JSON.stringify(failed), /TENANT_OWNER_ALREADY_EXISTS/);
    assert.equal(
      (await tenancy.listTenantsPage(platformToken, { keyword: code })).total,
      0,
    );
  }
  const company = await tenancy.createTenant(platformToken, request);
  assert.equal(company.membershipCount, 1);
  assert.ok(!JSON.stringify(company).includes(password));
  const { accessToken: token, user } = await signIn(owner.username);
  assert.equal(user.activeTenant?.id, company.id);
  assert.equal(user.activeMembership?.isOwner, true);
  assert.ok(
    !user.permissionCodes.some((permission) =>
      permission.startsWith('platform:'),
    ),
  );
  await smoke.apiRequest('/core/tenancy/tenants', { token, expected: [403] });
  const department = await system.createDept(token, {
    code: 'support',
    name: `Support ${index}`,
  });
  const post = await system.createPost(token, {
    code: 'team',
    name: `Team ${index}`,
  });
  assert.deepEqual(
    (await system.listDeptOptions(token)).map((option) => option.id),
    [department.id],
  );
  assert.deepEqual(
    (await system.listPostOptions(token)).map((option) => option.name),
    [post.name],
  );
  const role = await rbac.createRole(token, {
    code: 'reader',
    name: 'Directory reader',
    permissionCodes: ['core:user:read'],
    dataScope: 'self',
  });
  const account = await rbac.createUser(token, {
    ...employee,
    deptId: department.id,
    postCodes: [post.code],
  });
  assert.equal(account.deptId, department.id);
  assert.deepEqual(account.postCodes, [post.code]);
  assert.deepEqual(account.roleCodes, ['employee']);
  const { accessToken: initial } = await signIn(employee.username);
  await smoke.apiRequest('/core/users', { token: initial, expected: [403] });
  await rbac.assignUserRoles(token, account.id, {
    roleCodes: ['employee', role.code],
  });
  await smoke.apiRequest('/auth/me', { token: initial, expected: [401] });
  const { accessToken: granted } = await signIn(employee.username);
  await smoke.apiRequest(`/core/users/${user.id}`, {
    token: granted,
    expected: [404],
  });
  assert.equal((await rbac.getUser(granted, account.id)).id, account.id);
  const own = await rbac.listUsers(granted);
  assert.deepEqual(
    own.list.map((row) => row.id),
    [account.id],
  );
  await rbac.assignUserRoles(token, account.id, { roleCodes: ['employee'] });
  await smoke.apiRequest('/auth/me', { token: granted, expected: [401] });
  const { accessToken: revoked } = await signIn(employee.username);
  await smoke.apiRequest('/core/users', { token: revoked, expected: [403] });
  await rbac.setUserStatus(token, account.id, { enabled: false });
  await smoke.apiRequest('/auth/me', { token: revoked, expected: [401] });
  await smoke.apiRequest('/auth/login', {
    method: 'POST',
    body: { username: employee.username, password },
    expected: [401, 403],
  });
  assert.ok(
    !(await rbac.listUserOptions(token)).some((row) => row.id === account.id),
  );
  await rbac.setUserStatus(token, account.id, { enabled: true });
  assert.ok(
    (await rbac.listUserOptions(token)).some((row) => row.id === account.id),
  );
  assert.equal(
    (await signIn(employee.username)).user.activeTenant?.id,
    company.id,
  );
  return { company, token, account, department };
}

async function main() {
  const db = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: assertString(process.env.DATABASE_URL, 'DATABASE_URL'),
    }),
  });
  try {
    for (const path of ['depts', 'posts', 'dict-data'] as const) {
      await smoke.apiRequest(`/core/${path}/simple-list`, { expected: [401] });
    }
    const { accessToken: platform } = await smoke.login();
    await tenancy.createTenantPlan(platform, {
      code: planCode,
      name: 'Directory only',
      limits: { accountLimit: 2 },
      moduleCodes: [
        'core.dashboard',
        'core.user',
        'core.dept',
        'core.role',
        'core.post',
      ],
    });
    const a = await openCompany(platform, 0);
    const b = await openCompany(platform, 1);
    for (const [source, target] of [
      [a, b],
      [b, a],
    ]) {
      const users = await rbac.listUsers(source.token);
      assert.equal(users.total, 2);
      assert.ok(!users.list.some((user) => user.id === target.account.id));
      await smoke.apiRequest(`/core/users/${target.account.id}`, {
        token: source.token,
        expected: [404],
      });
      await smoke.apiRequest(`/core/users/${target.account.id}/status`, {
        token: source.token,
        method: 'PATCH',
        body: { enabled: false },
        expected: [404],
      });
      await smoke.apiRequest(`/core/users/${source.account.id}`, {
        token: source.token,
        method: 'PATCH',
        body: { deptId: target.department.id },
        expected: [404],
      });
      assert.equal(
        (await rbac.getUser(source.token, source.account.id)).deptId,
        source.department.id,
      );
      await smoke.apiRequest('/core/roles', {
        token: source.token,
        method: 'POST',
        expected: [400],
        body: {
          code: 'invalid',
          name: 'Invalid role',
          permissionCodes: ['platform:tenant:read'],
        },
      });
    }
    const overflow = `overflow-${run}`;
    usernames.push(overflow);
    const cap = await smoke.apiRequest('/core/users', {
      token: a.token,
      method: 'POST',
      expected: [400],
      body: {
        username: overflow,
        displayName: 'Overflow',
        password,
        roleCodes: ['employee'],
      },
    });
    assert.match(JSON.stringify(cap), /TENANT_MEMBER_ACCOUNT_LIMIT_REACHED/);
    assert.equal(await db.user.count({ where: { username: overflow } }), 0);

    await tenancy.createTenantMember(platform, b.company.id, {
      userId: a.account.id,
      status: 'active',
      roleCodes: ['reader', 'employee'],
    });
    const login = await rbac.login({ username: a.account.username, password });
    assert.equal(login.status, 'tenant_selection_required');
    assert.equal(login.tenantOptions.length, 2);
    const selected = await rbac.selectTenant({
      loginTicket: login.loginTicket,
      tenantId: a.company.id,
    });
    assert.equal(selected.user.activeTenant?.id, a.company.id);
    assert.ok(!selected.user.permissionCodes.includes('core:user:read'));
    const switched = await rbac.switchTenant(selected.accessToken, {
      tenantId: b.company.id,
    });
    assert.equal(switched.user.activeTenant?.id, b.company.id);
    assert.ok(switched.user.permissionCodes.includes('core:user:read'));
    await smoke.apiRequest('/auth/me', {
      token: selected.accessToken,
      expected: [401],
    });
    console.log(
      JSON.stringify({
        status: 'pass',
        checks: [
          'tenant.open.retry',
          'owner.login',
          'employee.dept',
          'employee.options.authenticated-scoped',
          'role.grant-revoke',
          'session.revoke',
          'membership.suspend-reactivate',
          'tenant.directory.isolation',
          'role.platform.denied',
          'plan.accountLimit',
          'tenant.select-switch',
        ],
      }),
    );
  } finally {
    try {
      await db.tenant.deleteMany({ where: { code: { in: companyCodes } } });
      await db.user.deleteMany({ where: { username: { in: usernames } } });
      await db.tenantPlan.deleteMany({ where: { code: planCode } });
    } finally {
      await db.$disconnect();
    }
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
