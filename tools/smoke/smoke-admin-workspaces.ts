import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { assertEqual } from './runtime';
import { withStudioBrowser } from './studio-browser';
import {
  expectStatus,
  smoke,
  withTestCompanies,
  type StudioActor,
} from './studio-fixture';

const dedicated = [
  ['crm', 'business:core:read', '/business/accounts', '往来单位'],
  ['leads', 'business:sales:read', '/business/overview', '客户经营'],
  ['cash', 'business:commerce:read', '/business/receivables', '应收'],
  ['life', 'business:lifecycle:read', '/business/lifecycle', '客户生命周期'],
  ['builder', 'tool:studio:read', '/tools/studio', '业务工作台'],
  [
    'approval',
    'collaboration:approval-lite:read',
    '/collaboration/approvals',
    '轻审批',
  ],
  ['todo', 'collaboration:todo:read', '/collaboration/todos', '待办'],
  ['stock', 'business:inventory:read', '/business/inventory', '仓库库存'],
] as const;

async function checkPage(page: Page, path: string, title: string) {
  await page
    .locator('main')
    .getByText(title, { exact: true })
    .first()
    .waitFor();
  await page
    .locator('main .ant-spin-spinning')
    .first()
    .waitFor({ state: 'hidden' });
  assertEqual(new URL(page.url()).pathname, path, 'authorized workspace');
  assert.equal(
    await page
      .locator('.ant-result-403,.ant-result-404,.ant-alert-error')
      .count(),
    0,
  );
}

async function downloadCsv(page: Page, domain: string, resource: string) {
  const [download, response] = await Promise.all([
    page.waitForEvent('download'),
    page.waitForResponse((res) =>
      new URL(res.url()).pathname.endsWith('/business/' + domain + '/export'),
    ),
    page.getByTestId('business-export').click(),
  ]);
  assert.equal(response.status(), 200);
  const params = new URL(response.url()).searchParams;
  assert.equal(params.get('resource'), resource);
  const file = await download.path();
  assert.ok(file);
  assert.ok(download.suggestedFilename().endsWith('.csv'));
  const csv = await readFile(file, 'utf8');
  assert.ok(!csv.includes('tenantId'));
  return { csv, params };
}

async function chooseCustomer(
  page: Page,
  key: string,
  number: string,
  name: string,
  amount?: string,
) {
  const modal = page.locator('.ant-modal:visible');
  const picker = modal.locator('input#customerId');
  await picker.click();
  await picker.fill(key);
  const option = page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: number });
  await option.click();
  await modal
    .getByText(number, { exact: false })
    .filter({ visible: true })
    .first()
    .waitFor();
  await modal.locator('input#name').fill(name);
  if (amount) await modal.locator('input#amount').fill(amount);
  await modal.locator('.ant-modal-footer .ant-btn-primary').click();
  await modal.waitFor({ state: 'hidden' });
  await page
    .locator('tr.ant-table-row')
    .filter({ hasText: name })
    .first()
    .waitFor();
}

withTestCompanies(async ({ owner, other, password, employee }) => {
  const {
    businessCore: core,
    businessSales: sales,
    businessCommerce: cash,
  } = smoke.clients;
  const customer = await core.createCustomer(other.token, {
    name: '第一位客户',
    owner: other.username,
    source: 'referral',
  });
  // Page 1 is newest first. The original customer must now be outside the
  // historical first-100 preload, including when looking up a customer by ID.
  for (let i = 1; i <= 100; i++) {
    await core.createCustomer(other.token, {
      name: '客户 ' + i,
      owner: other.username,
      source: 'referral',
    });
  }
  const first = await core.listCustomers(other.token, { pageSize: 100 });
  assert.equal(first.total, 101);
  assert.ok(first.items.every((item) => item.id !== customer.id));
  const salesRep = await employee(other, 'sales-rep', [
    'business:core:read',
    'business:core:create',
    'business:commerce:read',
    'business:commerce:create',
    'business:commerce:update',
    'business:fulfillment:read',
    'business:fulfillment:create',
    'business:fulfillment:manage',
  ]);
  const mixed = await employee(other, 'mixed', [
    'business:core:read',
    'business:commerce:read',
    'business:commerce:create',
    'business:commerce:update',
  ]);
  await expectStatus(
    core.updateCustomer(mixed.token, customer.id, { name: '不可修改' }),
    403,
  );
  const restricted = await employee(other, 'export-only', [
    'business:core:export',
    'business:commerce:export',
    'business:sales:export',
    'business:lifecycle:export',
  ]);
  for (const { token } of [mixed, restricted]) {
    await expectStatus(
      core.exportBusinessCore(token, { resource: 'customers' }),
      403,
    );
    await expectStatus(
      cash.exportBusinessCommerce(token, { resource: 'receivables' }),
      403,
    );
    await expectStatus(
      sales.exportBusinessSales(token, { resource: 'leads' }),
      403,
    );
    await expectStatus(
      smoke.clients.businessLifecycle.exportBusinessLifecycle(token, {
        resource: 'customers',
      }),
      403,
    );
  }
  const actors: { actor: StudioActor; path: string; title: string }[] = [];
  for (const [role, code, path, title] of dedicated) {
    // Keep both companies within their real eight-account limit. The two
    // money views must also work without access to the customer directory.
    const company = role === 'cash' || role === 'life' ? other : owner;
    actors.push({ actor: await employee(company, role, [code]), path, title });
  }
  const leadReader = actors.find(({ path }) => path === '/business/overview');
  assert.ok(leadReader);
  const summary = await sales.getSummary(leadReader.actor.token);
  for (const field of [
    'customers',
    'contacts',
    'openTasks',
    'overdueTasks',
    'customersByLevel',
  ]) {
    assert.equal(Object.hasOwn(summary, field), false, field);
  }
  assert.equal((await sales.getSummary(other.token)).customers, 101);
  for (const currency of ['CNY', 'USD']) {
    const draft = await cash.createContract(other.token, {
      currency,
      owner: other.username,
      customerId: customer.id,
      name: currency + ' 合同',
      amount: '100',
    });
    await cash.activateContract(other.token, draft.id);
    const item = await cash.createReceivable(other.token, {
      name: currency + ' 货款',
      contractId: draft.id,
      dueAt: new Date(Date.now() - 86400000).toISOString(),
    });
    if (currency === 'USD')
      await cash.recordReceivablePayment(other.token, item.id, {
        amount: '25',
      });
  }
  await withStudioBrowser(
    password,
    async (session) => {
      for (const { actor, path, title } of actors) {
        const { page } = await session(actor, path);
        await checkPage(page, path, title);
        if (path === '/business/overview') {
          await page.goto('/business/leads');
          await checkPage(page, '/business/leads', '线索');
          assert.equal(
            await page
              .locator('.ant-statistic-title')
              .filter({ hasText: /待办任务|^客户$/ })
              .count(),
            0,
          );
        }
        if (['/business/receivables', '/business/lifecycle'].includes(path))
          await page.getByText('USD 75.00', { exact: true }).first().waitFor();
        if (path.startsWith('/business/'))
          assert.equal(
            await page.getByRole('button', { name: /导\s*出/ }).count(),
            0,
          );
        await page.context().close();
        console.log('PASS landing', path);
      }
      const { page: readOnly } = await session(mixed, '/business/accounts');
      await readOnly.locator('tr.ant-table-row').first().waitFor();
      assert.equal(await readOnly.getByTestId('business-export').count(), 0);
      assert.equal(await readOnly.getByTestId('crm-create').count(), 0);
      assert.equal(await readOnly.getByTestId('crm-edit').count(), 0);
      await readOnly.goto('/dashboard');
      await readOnly.waitForURL((url) => url.pathname === '/business/accounts');
      await readOnly.context().close();

      const { page } = await session(salesRep, '/business/fulfillment');
      await page.goto('/business/accounts');
      await page.locator('tr.ant-table-row').first().waitFor();
      await checkPage(page, '/business/accounts', '往来单位');
      await page.getByTestId('crm-create').waitFor();
      assert.equal(await page.getByTestId('crm-edit').count(), 0);
      await page.goto('/business/tasks');
      await checkPage(page, '/business/tasks', '任务');
      await page.goto('/business/contacts');
      await page.getByTestId('crm-create').click();
      await chooseCustomer(page, customer.name, customer.number, '测试联系人');
      assert.equal(
        (await core.listContacts(salesRep.token, { customerId: customer.id }))
          .total,
        1,
      );
      await page.goto('/business/receivables');
      await page.getByText('CNY 100.00', { exact: true }).first().waitFor();
      await page.getByText('USD 75.00', { exact: true }).first().waitFor();
      await page
        .getByTestId('receivable-aging')
        .getByText(/逾期 2 笔/)
        .waitFor();
      await page.goto('/business/contracts');
      await page.getByTestId('supply-crm-new').click();
      await chooseCustomer(
        page,
        customer.number,
        customer.number,
        '远程选择合同',
        '10.00',
      );
      const contracts = await cash.listContracts(salesRep.token, {
        customerId: customer.id,
      });
      assert.ok(contracts.items.some((row) => row.name === '远程选择合同'));
      const expand = page.getByText('展开', { exact: true });
      if (await expand.isVisible()) await expand.click();
      const search = page.locator('form input[id$="customerId"]:visible');
      await search.click();
      await search.fill(customer.name);
      await page
        .locator('.ant-select-dropdown:visible .ant-select-item-option')
        .filter({ hasText: customer.number })
        .click();
      const filtered = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.pathname.endsWith('/contracts') &&
          url.searchParams.get('customerId') === customer.id
        );
      });
      await page.getByRole('button', { name: /查\s*询/ }).click();
      assert.equal((await filtered).status(), 200);
      await page.context().close();
      const { page: writer } = await session(other);
      await writer.goto('/business/lifecycle');
      await writer.getByText('USD 75.00', { exact: true }).first().waitFor();
      await writer.locator('tr.ant-table-row').first().waitFor();
      const initial = await downloadCsv(writer, 'lifecycle', 'customers');
      assert.ok(
        initial.csv.includes('contractCount') && initial.csv.includes('客户 '),
      );
      assert.ok(!initial.csv.includes(customer.id));
      assert.equal(initial.csv.trim().split('\n').length, 11);
      const lifecycleSearch = writer.locator(
        'form input[id$="keyword"]:visible',
      );
      await lifecycleSearch.fill(customer.number);
      await writer.getByRole('button', { name: /查\s*询/ }).click();
      await writer
        .locator('tr.ant-table-row')
        .filter({ hasText: customer.name })
        .first()
        .waitFor();
      const filteredPage = await downloadCsv(writer, 'lifecycle', 'customers');
      assert.equal(filteredPage.params.get('keyword'), customer.number);
      assert.ok(filteredPage.csv.includes(customer.name));
      assert.equal(filteredPage.csv.trim().split('\n').length, 2);
      await writer.goto('/business/receivables');
      await writer.locator('tr.ant-table-row').first().waitFor();
      const money = await downloadCsv(writer, 'commerce', 'receivables');
      for (const value of [
        'USD',
        'CNY',
        '75.00',
        'balance',
        'isOverdue',
        'overdueDays',
      ]) {
        assert.ok(money.csv.includes(value), value);
      }
      assert.equal(money.csv.trim().split('\n').length, 3);
      await writer.goto('/business/contacts');
      await writer.locator('tr.ant-table-row').first().waitFor();
      const contacts = await downloadCsv(writer, 'core', 'contacts');
      assert.ok(
        contacts.csv.includes('测试联系人') &&
          contacts.csv.includes(customer.name),
      );
      await writer.goto('/business/opportunities');
      await writer.getByTestId('crm-create').click();
      await chooseCustomer(
        writer,
        customer.number,
        customer.number,
        '测试商机',
      );
      assert.equal(
        (
          await sales.listOpportunities(other.token, {
            customerId: customer.id,
          })
        ).total,
        1,
      );
      await writer
        .locator('tr.ant-table-row')
        .filter({ hasText: '测试商机' })
        .first()
        .waitFor();
      const pipeline = await downloadCsv(writer, 'sales', 'opportunities');
      assert.ok(
        pipeline.csv.includes('测试商机') &&
          pipeline.csv.includes(customer.name),
      );
      console.log(
        'PASS four enterprise CSV endpoints, filtered page and partial balance',
      );
      await writer.getByTestId('crm-edit').first().click();
      await writer
        .locator('.ant-modal:visible')
        .getByText(customer.name, { exact: false })
        .filter({ visible: true })
        .first()
        .waitFor();
      console.log(
        'PASS restricted roles, navigation, customer #101 by name and number, edit labels and mixed-currency aging',
      );
    },
    '/business',
  );
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
