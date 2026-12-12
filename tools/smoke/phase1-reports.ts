import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Browser, Page } from 'playwright-core';
import { createTypedSmokeRuntime } from './runtime';
import { disconnectSmokePrisma, getSmokePrisma } from './prisma';
import { login } from './phase1-login';
import { capture } from './phase1-evidence';
import { verifyTickets } from './phase1-tickets';

async function verifyReport(
  owner: Page,
  token: string,
  outsider: Page,
  otherToken: string,
) {
  const {
    clients: { collaboration },
    apiRequest,
  } = createTypedSmokeRuntime();
  const report = '/optional/reports';
  const total = (page: Page) => page.locator('[data-report-status=all]');
  const exportButton = owner.getByRole('button', { name: /导出全部/ });
  await outsider.goto(report);
  await total(outsider).filter({ hasText: /\D0$/ }).waitFor();
  assert.equal(
    await outsider.getByRole('button', { name: /导出全部/ }).isDisabled(),
    true,
  );
  const titles = new Set<string>();
  for (let i = 0; i < 21; i++) {
    const title = '办公设备巡检 ' + String(i + 1).padStart(2, '0');
    const item = await collaboration.createTicket(token, {
      title,
      description: '检查设备台账并跟进维修记录。',
    });
    assert.equal(item.status, 'new');
    titles.add(title);
  }
  const expected = await collaboration.listTickets(token, {
    status: 'new',
    pageSize: 50,
  });
  assert.equal(expected.total, titles.size);
  assert.deepEqual(new Set(expected.items.map((item) => item.title)), titles);
  await apiRequest(`/collaboration/tickets/${expected.items[0].id}`, {
    token: otherToken,
    expected: [404],
  });
  const all = await collaboration.listTickets(token, { pageSize: 50 });
  await owner.route(
    '**/collaboration/tickets/summary',
    (route) => route.abort(),
    { times: 1 },
  );
  await owner.goto(report);
  await owner.getByText('报表加载失败，请刷新后重试。').waitFor();
  assert.ok(await exportButton.isDisabled());
  await owner
    .locator('main button')
    .filter({ hasText: /^刷\s*新$/ })
    .first()
    .click();
  await total(owner)
    .filter({ hasText: new RegExp('\\D' + all.total + '$') })
    .waitFor();
  await owner
    .locator('[data-report-status=new]')
    .filter({ hasText: /21$/ })
    .click();
  await exportButton.filter({ hasText: /21/ }).waitFor();
  const rows = owner.locator('tr[data-row-key]');
  await rows.nth(19).waitFor();
  assert.equal(await rows.count(), 20);
  await capture(owner, '03-report');
  await owner.locator('.ant-pagination-item-2').click();
  await owner.getByText(expected.items[20].title, { exact: true }).waitFor();
  assert.equal(await rows.count(), 1);
  const [download] = await Promise.all([
    owner.waitForEvent('download'),
    exportButton.click(),
  ]);
  assert.equal(download.suggestedFilename(), 'opencore-tickets-new.csv');
  const csv = await readFile(await download.path(), 'utf8');
  const lines = csv.trim().split(/\r?\n/).slice(1);
  assert.equal(lines.length, 21);
  for (const item of expected.items)
    assert.equal(
      lines.filter(
        (line) => line.includes(item.number) && line.includes(item.title),
      ).length,
      1,
    );
  await outsider.reload();
  await total(outsider).filter({ hasText: /\D0$/ }).waitFor();
  assert.equal((await collaboration.listTickets(otherToken, {})).total, 0);
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.reload();
  await total(owner)
    .filter({ hasText: new RegExp('\\D' + all.total + '$') })
    .waitFor();
  await owner.locator('[data-report-status=processing]').click();
  await exportButton.filter({ hasText: /全部 1 条/ }).waitFor();
  const label = owner.locator('.opencore-account-label');
  await label.waitFor();
  assert.ok(
    await label.evaluate(
      (element) =>
        element.getBoundingClientRect().bottom <= 56 &&
        element.getBoundingClientRect().right <= window.innerWidth,
    ),
  );
  await capture(owner, '04-mobile');
  console.log(
    'Report matched API, 21/21 CSV rows, failed fetch, retry, isolated empty tenant and mobile filter verified.',
  );
}

export async function verifyWork(
  browser: Browser,
  baseURL: string,
  platformToken: string,
) {
  const {
    clients: { tenancy, rbac, system },
  } = createTypedSmokeRuntime();
  const run = randomBytes(6).toString('hex');
  const password = randomBytes(18).toString('hex');
  const codes = ['work-' + run, 'check-' + run];
  const employee = 'staff-' + run;
  const pages: Page[] = [];
  async function signIn(username: string) {
    const page = await browser.newPage({ baseURL, locale: 'zh-CN' });
    pages.push(page);
    page.setDefaultTimeout(15000);
    return { page, token: await login(page, username, password) };
  }
  async function company(code: string) {
    const owner = {
      username: code,
      displayName: '公司管理员 ' + code,
      password,
    };
    await tenancy.createTenant(platformToken, {
      code,
      slug: code,
      name: '验收公司 ' + code,
      owner,
      planCode: 'system.full',
    });
    return signIn(code);
  }
  const db = getSmokePrisma();
  try {
    const owner = await company(codes[0]);
    const other = await company(codes[1]);
    const role = await rbac.createRole(owner.token, {
      code: 'support',
      name: '工单经办人',
      permissionCodes: [
        'core:dashboard:read',
        'core:file:read',
        'collaboration:ticket:read',
        'collaboration:ticket:update',
      ],
    });
    await rbac.createUser(owner.token, {
      username: employee,
      displayName: '技术支持',
      password,
      roleCodes: [role.code],
    });
    const staff = await signIn(employee);
    await staff.page.locator('.opencore-account-label').waitFor();
    assert.equal(
      await staff.page.locator('header button[aria-label="工具"]').count(),
      0,
    );
    try {
      await verifyTickets(owner.page, staff.page, employee);
    } finally {
      const files = await system.listFiles(owner.token, {
        page: 1,
        pageSize: 20,
      });
      for (const file of files.items)
        await system.deleteFile(owner.token, file.id);
    }
    await capture(staff.page, '02-ticket');
    const inbox = await system.listNoticeInbox(staff.token, {
      page: 1,
      pageSize: 5,
    });
    assert.ok(inbox.total > 0);
    assert.equal(
      (await system.listNoticeInbox(owner.token)).total,
      0,
      'Targeted notifications must not reach other company members',
    );
    assert.equal((await system.listNoticeInbox(other.token)).total, 0);
    await staff.page.getByRole('button', { name: '系统通知收件箱' }).click();
    const drawer = staff.page.locator('.ant-drawer:visible');
    const firstNotice = drawer
      .locator('article')
      .filter({ hasText: inbox.items[0].title })
      .first();
    await firstNotice.getByRole('button', { name: /标为已读/ }).click();
    await firstNotice.getByText('已读', { exact: true }).waitFor();
    assert.equal(
      (await system.getNoticeInboxItem(staff.token, inbox.items[0].id)).read,
      true,
    );
    assert.equal(new URL(staff.page.url()).pathname, '/collaboration/tickets');
    await capture(staff.page, '08-inbox');
    console.log(
      'Ticket creation, assignment, transitions and attachment verified.',
    );
    await verifyReport(owner.page, owner.token, other.page, other.token);
  } finally {
    await Promise.all(pages.map((page) => page.close()));
    try {
      await db.tenant.deleteMany({ where: { code: { in: codes } } });
      await db.user.deleteMany({
        where: { username: { in: [...codes, employee] } },
      });
    } finally {
      await disconnectSmokePrisma();
    }
  }
}
