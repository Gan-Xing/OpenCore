import { strict as assert } from 'node:assert';
import type { Page } from 'playwright-core';
import { withStudioBrowser } from './studio-browser';
import { smoke, withTestCompanies, type StudioActor } from './studio-fixture';

const dedicated = [
  ['crm', 'business:core:read', '/business/accounts', '往来单位'],
  ['leads', 'business:sales:read', '/business/overview', '客户经营'],
  ['cash', 'business:commerce:read', '/business/receivables', '应收'],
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
  assert.equal(new URL(page.url()).pathname, path);
  assert.equal(
    await page
      .locator('.ant-result-403,.ant-result-404,.ant-alert-error')
      .count(),
    0,
  );
}

async function chooseCustomer(
  page: Page,
  key: string,
  number: string,
  name: string,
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
  const actors: { actor: StudioActor; path: string; title: string }[] = [];
  for (const [role, code, path, title] of dedicated) {
    actors.push({ actor: await employee(owner, role, [code]), path, title });
  }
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
        }
        await page.context().close();
        console.log('PASS landing', path);
      }
      const { page: readOnly } = await session(mixed, '/business/accounts');
      await readOnly.locator('tr.ant-table-row').first().waitFor();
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
      await page.context().close();
      const { page: writer } = await session(other);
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
