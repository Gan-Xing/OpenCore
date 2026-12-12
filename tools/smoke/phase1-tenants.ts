import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import type {
  SystemDeptSummary,
  TenantSummary,
  UserSummary,
} from '@opencore/sdk';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import type { Browser, Page } from 'playwright-core';
import { login } from './phase1-login';
import { assertString, createTypedSmokeRuntime } from './runtime';

const modal = (page: Page) => page.locator('.ant-modal:visible');
const confirm = (page: Page) =>
  modal(page).locator('.ant-modal-footer .ant-btn-primary').click();
const newButton = (page: Page) =>
  page.locator('button:visible').filter({ hasText: /^新\s*建$/ });

async function mutation<T>(
  page: Page,
  path: string,
  action: () => Promise<void>,
  status = 201,
  method = 'POST',
): Promise<T> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === method &&
        new URL(res.url()).pathname === '/api' + path,
    ),
    action(),
  ]);
  assert.equal(
    response.status(),
    status,
    `${method} ${path} unexpected status`,
  );
  return response.json();
}

async function select(page: Page, field: string, option: string) {
  const control = modal(page).locator('#' + field);
  await control.click();
  if (field === 'permissionCodes') await control.fill(option);
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: option })
    .first()
    .click();
  await modal(page).locator('.ant-modal-title').click();
}

async function createCompany(
  root: Page,
  code: string,
  owner: string,
  password: string,
  limitedPlan?: string,
  duplicate?: string,
) {
  await root.getByRole('button', { name: '创建租户', exact: true }).click();
  const form = modal(root);
  for (const [field, value] of Object.entries({
    code,
    slug: code,
    name: '公司 ' + code,
    owner_username: duplicate ?? owner,
    owner_displayName: '管理员 ' + code,
    owner_password: password,
  })) {
    await form.locator('#' + field).fill(value);
  }
  if (limitedPlan) {
    await select(root, 'planCode', limitedPlan);
    await form.getByText(new RegExp(limitedPlan)).first().waitFor();
  }
  if (duplicate) {
    const error = await mutation(
      root,
      '/core/tenancy/tenants',
      () => confirm(root),
      400,
    );
    assert.match(JSON.stringify(error), /TENANT_OWNER_ALREADY_EXISTS/);
    await form
      .locator('.ant-alert-error')
      .filter({ hasText: '已被使用' })
      .waitFor();
    await form.locator('#owner_username').fill(owner);
  }
  const company = await mutation<TenantSummary>(
    root,
    '/core/tenancy/tenants',
    () => confirm(root),
  );
  assert.equal(company.code, code);
  assert.equal(company.membershipCount, 1);
  assert.equal(company.planCode, limitedPlan ?? 'system.full');
  await form.waitFor({ state: 'hidden' });
  return company;
}

async function createTeam(
  page: Page,
  code: string,
  username: string,
  password: string,
) {
  const form = modal(page);
  await page.goto('/system/depts');
  await newButton(page).click();
  const name = '支持组 ' + code;
  await form.locator('#code').fill('support');
  await form.locator('#name').fill(name);
  const dept = await mutation<SystemDeptSummary>(page, '/core/depts', () =>
    confirm(page),
  );
  await form.waitFor({ state: 'hidden' });
  await page.getByText(name).first().waitFor();

  await page.goto('/system/roles');
  await page
    .getByRole('row')
    .filter({ hasText: 'tenant-owner' })
    .first()
    .waitFor();
  await newButton(page).click();
  await form.locator('#code').fill('reader');
  await form.locator('#name').fill('通讯录查看员');
  await select(page, 'permissionCodes', 'core:user:read');
  await mutation(page, '/core/roles', () => confirm(page));
  await form.waitFor({ state: 'hidden' });
  await page.getByRole('row').filter({ hasText: 'reader' }).first().waitFor();

  await page.goto('/system/users');
  await page.getByText(name).first().waitFor();
  await newButton(page).click();
  await form.locator('#username').fill(username);
  await form.locator('#displayName').fill('员工 ' + code);
  await form.locator('#password').fill(password);
  await form.locator('#deptId').click();
  await page
    .locator('.ant-select-dropdown:visible,.ant-tree-select-dropdown:visible')
    .getByText(name, { exact: true })
    .first()
    .click();
  const employee = await mutation<UserSummary>(page, '/core/users', () =>
    confirm(page),
  );
  await form.waitFor({ state: 'hidden' });
  assert.deepEqual(employee.roleCodes, ['employee']);
  assert.equal(employee.deptId, dept.id);
  await page.reload();
  await page.getByRole('row').filter({ hasText: username }).first().waitFor();
  return employee;
}

async function toggleReader(page: Page, employee: UserSummary, grant: boolean) {
  await page
    .getByRole('button', { name: '为 ' + employee.username + ' 分配角色' })
    .click();
  await select(page, 'roleCodes', 'reader');
  const result = await mutation<{ roleCodes: string[] }>(
    page,
    `/core/users/${employee.id}/roles`,
    () => confirm(page),
    200,
    'PATCH',
  );
  assert.equal(result.roleCodes.includes('reader'), grant);
  await modal(page).waitFor({ state: 'hidden' });
}

async function toggleStatus(
  page: Page,
  employee: UserSummary,
  enabled: boolean,
) {
  await page
    .getByRole('button', {
      name: (enabled ? '启用 ' : '停用 ') + employee.username,
    })
    .click();
  const result = await mutation<{ enabled: boolean }>(
    page,
    `/core/users/${employee.id}/status`,
    () => page.locator('.ant-popconfirm:visible .ant-btn-primary').click(),
    200,
    'PATCH',
  );
  assert.equal(result.enabled, enabled);
}

async function denied(page: Page, path: string) {
  await page.goto(path);
  await page
    .locator('.ant-result-403,.ant-result-title')
    .filter({ hasText: /403|无权|没有权限/ })
    .first()
    .waitFor();
  assert.equal(await page.locator(`a[href="${path}"]`).count(), 0);
}

export async function verifyTenants(
  browser: Browser,
  baseURL: string,
  root: Page,
) {
  const { clients, apiRequest } = createTypedSmokeRuntime();
  const db = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: assertString(process.env.DATABASE_URL, 'DATABASE_URL'),
    }),
  });
  const suffix = randomBytes(5).toString('hex');
  const planCode = 'ui.' + suffix;
  const password = randomBytes(16).toString('hex');
  const codes = ['a-' + suffix, 'b-' + suffix];
  const owners = codes.map((code) => 'owner-' + code);
  const employees = codes.map((code) => 'staff-' + code);
  const overflow = 'extra-' + suffix;
  const contexts = await Promise.all(
    [0, 1, 2].map(() =>
      browser.newContext({
        baseURL,
        locale: 'zh-CN',
        viewport: { width: 1440, height: 960 },
      }),
    ),
  );
  try {
    const token = assertString(
      await root.evaluate(
        () =>
          sessionStorage.getItem('opencore.admin.token') ??
          localStorage.getItem('opencore.admin.token'),
      ),
      'platform session',
    );
    const full = (await clients.tenancy.listTenantPlans(token)).find(
      (plan) => plan.code === 'system.full',
    );
    assert.ok(full);
    await clients.tenancy.createTenantPlan(token, {
      code: planCode,
      name: '两人套餐',
      limits: { accountLimit: 2 },
      moduleCodes: full.moduleCodes,
    });
    await root.goto('/system/tenants');
    const a = await createCompany(
      root,
      codes[0],
      owners[0],
      password,
      planCode,
    );
    const b = await createCompany(
      root,
      codes[1],
      owners[1],
      password,
      undefined,
      owners[0],
    );
    const [first, second, worker] = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    const [ownerA, ownerB] = await Promise.all([
      login(first, owners[0], password),
      login(second, owners[1], password),
    ]);
    await denied(first, '/system/tenants');
    await apiRequest('/core/tenancy/tenants', {
      token: ownerA,
      expected: [403],
    });
    const [staffA, staffB] = await Promise.all([
      createTeam(first, a.code, employees[0], password),
      createTeam(second, b.code, employees[1], password),
    ]);
    for (const [page, session, foreign] of [
      [first, ownerA, staffB],
      [second, ownerB, staffA],
    ] as const) {
      assert.equal(
        await page
          .getByRole('row')
          .filter({ hasText: foreign.username })
          .count(),
        0,
      );
      await apiRequest(`/core/users/${foreign.id}`, {
        token: session,
        expected: [404],
      });
    }

    await newButton(first).click();
    await modal(first).locator('#username').fill(overflow);
    await modal(first).locator('#displayName').fill('超过人数');
    await modal(first).locator('#password').fill(password);
    const limit = await mutation(
      first,
      '/core/users',
      () => confirm(first),
      400,
    );
    assert.match(JSON.stringify(limit), /TENANT_MEMBER_ACCOUNT_LIMIT_REACHED/);
    await modal(first)
      .locator('.ant-alert-error')
      .filter({ hasText: '账号数已达上限' })
      .waitFor();
    await modal(first).locator('.ant-modal-close').click();
    await modal(first).waitFor({ state: 'hidden' });
    assert.equal((await clients.rbac.listUsers(ownerA)).total, 2);

    const before = await login(worker, staffA.username, password);
    await denied(worker, '/system/users');
    await apiRequest('/core/users', { token: before, expected: [403] });
    await toggleReader(first, staffA, true);
    await apiRequest('/auth/me', { token: before, expected: [401] });
    const granted = await login(worker, staffA.username, password);
    await worker.goto('/system/users');
    await worker
      .getByRole('row')
      .filter({ hasText: owners[0] })
      .first()
      .waitFor();
    assert.ok(await newButton(worker).isDisabled());
    await toggleReader(first, staffA, false);
    await apiRequest('/auth/me', { token: granted, expected: [401] });
    await worker.goto('/dashboard');
    await worker.waitForURL((url) => url.pathname === '/user/login');
    const revoked = await login(worker, staffA.username, password);
    await denied(worker, '/system/users');
    await toggleStatus(first, staffA, false);
    await apiRequest('/auth/me', { token: revoked, expected: [401] });
    await worker.goto('/dashboard');
    await worker.waitForURL((url) => url.pathname === '/user/login');
    await toggleStatus(first, staffA, true);
    await clients.tenancy.createTenantMember(token, b.id, {
      userId: staffA.id,
      status: 'active',
      roleCodes: ['employee', 'reader'],
    });
    await worker.goto('/user/login');
    await worker
      .getByPlaceholder('用户名', { exact: true })
      .fill(staffA.username);
    await worker.locator('input[type=password]').fill(password);
    await worker.getByRole('button', { name: /^登\s*录$/ }).click();
    await modal(worker)
      .getByRole('button', { name: new RegExp(b.code) })
      .waitFor();
    await modal(worker)
      .getByRole('button', { name: new RegExp(a.code) })
      .click();
    await worker.waitForURL('**/dashboard');
    const switcher = worker.getByRole('button', { name: '切换租户' });
    await switcher.filter({ hasText: a.code }).hover();
    // The switcher reloads immediately. Verify the persisted session after
    // navigation instead of reading a response body Chromium can discard.
    const [response] = await Promise.all([
      worker.waitForResponse(
        (candidate) =>
          candidate.request().method() === 'POST' &&
          new URL(candidate.url()).pathname === '/api/auth/switch-tenant',
      ),
      worker.waitForEvent('domcontentloaded'),
      worker.getByRole('menuitem', { name: new RegExp(b.code) }).click(),
    ]);
    assert.equal(response.status(), 201);
    await switcher.filter({ hasText: b.code }).waitFor();
    const freshToken = await worker.evaluate(
      () =>
        sessionStorage.getItem('opencore.admin.token') ??
        localStorage.getItem('opencore.admin.token'),
    );
    const switched = await clients.rbac.me(
      assertString(freshToken, 'switched session'),
    );
    assert.equal(switched.user.activeTenant?.id, b.id);
    await worker.goto('/system/users');
    await worker
      .getByRole('row')
      .filter({ hasText: staffB.username })
      .first()
      .waitFor();
    assert.equal(
      await worker.getByRole('row').filter({ hasText: owners[0] }).count(),
      0,
    );
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    try {
      await db.tenant.deleteMany({ where: { code: { in: codes } } });
      await db.user.deleteMany({
        where: { username: { in: [...owners, ...employees, overflow] } },
      });
      await db.tenantPlan.deleteMany({ where: { code: planCode } });
    } finally {
      await db.$disconnect();
    }
  }
}
