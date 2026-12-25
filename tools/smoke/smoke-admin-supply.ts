import { strict as assert } from 'node:assert';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { capture } from './phase1-evidence';
import { HttpStatusError } from './runtime';
import { readSupplySheet } from './supply-workbook';
import { withStudioBrowser } from './studio-browser';
import { supply, withSupplyActors } from './supply-fixture';
import { smoke, type StudioActor } from './studio-fixture';

const by = (p: Page, name: string) => p.getByTestId('supply-' + name);
const seen = (p: Page, text: string) =>
  p.getByText(text, { exact: false }).first().waitFor();
const tab = (p: Page, name: string) =>
  p.getByRole('tab', { name, exact: true }).click();
async function choose(p: Page, name: string, label: string) {
  const menus = p.locator('.ant-select-dropdown:visible');
  await menus.first().waitFor({ state: 'hidden' });
  await by(p, name).click();
  await menus
    .locator('.ant-select-item-option:visible')
    .filter({ hasText: label })
    .first()
    .click();
  await menus.first().waitFor({ state: 'hidden' });
}
async function save(p: Page) {
  const submit = by(p, 'save');
  await submit.click();
  await submit.waitFor({ state: 'hidden' });
}
async function screenshot(p: Page, name: string) {
  if (!process.env.OPENCORE_PHASE1_EVIDENCE) return;
  await p.locator('.ant-message-notice').first().waitFor({ state: 'hidden' });
  await p.evaluate(() => document.fonts.ready.then(() => true));
  await capture(p, 'supply-' + name);
}
async function addDirectory(p: Page, code: string, name: string) {
  await by(p, 'add-directory').click();
  await by(p, 'code').fill(code);
  await by(p, 'name').fill(name);
  await save(p);
  await seen(p, name);
}
async function decide(p: Page, comment: string, shot: string) {
  await p.goto('/collaboration/approvals');
  await by(p, 'oa-order').first().click();
  await by(p, 'do-approve').waitFor();
  await seen(p, '精密轴承');
  await screenshot(p, shot);
  await by(p, 'do-approve').click();
  await by(p, 'action-note').fill(comment);
  await save(p);
}
async function post(p: Page, action: string, quantity: string, note: string) {
  await by(p, 'do-' + action).click();
  if (note === '尾批验收入库') await by(p, 'updated').waitFor();
  await by(p, 'post-0').fill(quantity);
  await by(p, 'action-note').fill(note);
  await save(p);
}
async function book(p: Page, reference: string, amount: string) {
  await p.goto('/business/payables');
  await by(p, 'do-pay').click();
  await by(p, 'reference').fill(reference);
  assert.equal(Number(await by(p, 'payment').inputValue()), Number(amount));
  await save(p);
  await by(p, 'do-pay').waitFor({ state: 'hidden' });
}
async function checkExport(p: Page, name: 'payables' | 'movements') {
  const [file] = await Promise.all([
    p.waitForEvent('download'),
    by(p, 'export').click(),
  ]);
  assert.ok(file.suggestedFilename().endsWith('.xlsx'));
  const path = await file.path();
  assert.ok(path);
  assert.ok(file.suggestedFilename().startsWith(name + '-'));
  const bytes = await readFile(path);
  const rows = readSupplySheet(bytes);
  const dir = process.env.OPENCORE_PHASE1_EVIDENCE;
  if (dir) {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'supply-' + name + '.xlsx'), bytes, {
      mode: 0o600,
    });
  }
  return rows;
}
async function mobile(p: Page) {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  assert.ok(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    'Mobile page overflows horizontally',
  );
}

const dialog = (p: Page) => p.locator('.ant-modal:visible');
async function crmSave(p: Page) {
  await dialog(p).locator('.ant-modal-footer .ant-btn-primary').click();
  await dialog(p).waitFor({ state: 'hidden' });
}
async function crmOption(p: Page, id: string, label: string) {
  const choice = dialog(p).locator('.ant-select:has(input#' + id + ')');
  await choice.click();
  await p
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: label })
    .first()
    .click();
  await p
    .locator('.ant-select-dropdown:visible')
    .first()
    .waitFor({ state: 'hidden' });
}
async function signContract(p: Page, actor: StudioActor) {
  const { businessCore: core, businessCommerce: crm } = smoke.clients;
  const { token, username: owner } = actor;
  const customer = await core.createCustomer(token, {
    owner,
    name: '澄海精密制造',
    source: 'referral',
  });
  const product = await crm.createProduct(token, {
    sku: 'AX-100',
    name: '精密轴承',
    unit: '套',
    currency: 'CNY',
    listPrice: '1350',
  });
  await crm.createProduct(token, {
    sku: 'AX-200',
    name: '精密轴承',
    unit: '套',
    currency: 'CNY',
    listPrice: '1900',
  });
  await p.goto('/business/quotes');
  await by(p, 'crm-new').click();
  await dialog(p).locator('#name').fill('装配线轴承报价');
  await crmOption(p, 'lines_0_productId', 'AX-100');
  await dialog(p).locator('#lines_0_quantity').fill('10');
  assert.equal(
    Number(await dialog(p).locator('#lines_0_unitPrice').inputValue()),
    1350,
  );
  await crmSave(p);
  await by(p, 'crm-submit').click();
  await seen(p, '已发送');
  await by(p, 'crm-accept').click();
  await seen(p, '已接受');
  const quotes = await crm.listQuotes(token);
  assert.equal(quotes.total, 1);
  const quote = quotes.items[0];
  assert.equal(quote.lines[0].productId, product.id);
  assert.equal(quote.lines[0].productSku, product.sku);
  assert.equal(quote.lines[0].unit, product.unit);
  assert.equal(quote.customerId, customer.id);
  assert.equal(quote.totalAmount, '13500.00');
  await p.goto('/business/contracts');
  await by(p, 'crm-new').click();
  await crmOption(p, 'quoteId', quote.number);
  await dialog(p).locator('#name').fill('轴承供货合同');
  assert.equal(Number(await dialog(p).locator('#amount').inputValue()), 13500);
  assert.equal(await dialog(p).locator('#currency').inputValue(), 'CNY');
  await crmSave(p);
  await by(p, 'crm-activate').click();
  await by(p, 'crm-order').waitFor();
  const contract = (await crm.listContracts(token)).items[0];
  assert.equal(contract.status, 'active');
  assert.equal(contract.quoteId, quote.id);
  return contract;
}
async function collect(p: Page) {
  await by(p, 'crm-new').click();
  await dialog(p).locator('#name').fill('轴承供货合同回款');
  assert.equal(Number(await dialog(p).locator('#amount').inputValue()), 13500);
  await crmSave(p);
  await by(p, 'crm-payment').click();
  await dialog(p).locator('#amount').fill('13500');
  await crmSave(p);
  await seen(p, '已收清');
  await by(p, 'crm-payment').waitFor({ state: 'hidden' });
}
void withSupplyActors(async (a, password) => {
  await withStudioBrowser(
    password,
    async (session) => {
      console.log('Preparing a warehouse and approved trading partner');
      const { page: warehouse } = await session(
        a.warehouse,
        '/business/inventory',
      );
      assert.equal(new URL(warehouse.url()).pathname, '/business/inventory');
      await warehouse.getByRole('tab', { name: '仓库设置' }).waitFor();
      assert.equal(
        await warehouse
          .locator('aside')
          .getByText('系统管理', { exact: true })
          .count(),
        0,
      );
      await tab(warehouse, '仓库设置');
      await addDirectory(warehouse, 'SH01', '上海一号仓');
      await addDirectory(warehouse, 'HZ02', '杭州二号仓');
      const { page: purchasing } = await session(
        a.purchasing,
        '/business/procurement',
      );
      assert.equal(new URL(purchasing.url()).pathname, '/business/procurement');
      await tab(purchasing, '供应商');
      await addDirectory(purchasing, 'HC01', '海川工业零件');
      console.log('Starting fulfillment from an active CRM contract');
      const { page: sales } = await session(a.sales, '/business/fulfillment');
      const contract = await signContract(sales, a.sales);
      await by(sales, 'crm-order').click();
      await by(sales, 'new').click();
      await seen(sales, '精密轴承');
      assert.equal(await by(sales, 'quantity-0').isDisabled(), true);
      assert.equal(Number(await by(sales, 'quantity-0').inputValue()), 10);
      await choose(sales, 'warehouse', '上海一号仓');
      await by(sales, 'note').fill('按客户订单交付至装配车间');
      await screenshot(sales, 'contract');
      await save(sales);
      await seen(sales, '缺货');
      const shipment = await by(sales, 'detail').innerText();
      assert.equal(
        (await supply.listSales(a.sales.token, { contractId: contract.id }))
          .items[0].number,
        shipment,
      );
      await screenshot(sales, 'shortage');

      console.log('Requesting replenishment from the actual sales shortage');
      const { page: buyer } = await session(a.buyer, '/business/procurement');
      assert.equal(new URL(buyer.url()).pathname, '/business/procurement');
      await by(buyer, 'new').click();
      await choose(buyer, 'supplier', '海川工业零件');
      await choose(buyer, 'demand', shipment);
      await seen(buyer, '精密轴承');
      assert.equal(Number(await by(buyer, 'quantity-0').inputValue()), 10);
      await by(buyer, 'price-0').fill('999.99');
      await seen(buyer, '9,999.90');
      assert.equal(await by(buyer, 'finance').count(), 0);
      await by(buyer, 'price-0').fill('1000');
      await choose(buyer, 'reviewer', a.lead.username);
      await choose(buyer, 'finance', a.finance.username);
      await by(buyer, 'note').fill('补齐销售订单缺口，分两批送达上海一号仓');
      await screenshot(buyer, 'purchase');
      await save(buyer);
      await seen(buyer, '待主管审批');
      await screenshot(buyer, 'submitted');
      const purchase = await by(buyer, 'detail').innerText();
      const [submitted] = (await supply.listPurchases(a.buyer.token)).items;
      assert.equal(submitted.number, purchase);
      for (const actor of [a.observer, a.other]) {
        await assert.rejects(
          supply.listPurchases(actor.token, { id: submitted.id }),
          (e: unknown) => e instanceof HttpStatusError && e.status === 404,
        );
      }
      const { page: observer } = await session(
        a.observer,
        '/business/procurement',
      );
      assert.equal(new URL(observer.url()).pathname, '/business/procurement');
      await observer.locator('.ant-empty').first().waitFor();
      assert.equal(await by(observer, 'view').count(), 0);
      assert.equal(await by(observer, 'detail').count(), 0);
      assert.ok(
        !(await observer.locator('main').innerText()).includes(purchase),
      );
      for (const name of [
        'new',
        'do-approve',
        'do-place',
        'do-cancel',
        'export',
      ])
        assert.equal(await by(observer, name).count(), 0);
      console.log('Reviewing the linked OA record as two independent users');
      const { page: lead } = await session(a.lead, '/business/procurement');
      await lead.setViewportSize({ width: 390, height: 844 });
      await decide(lead, '核准采购数量和交期', 'manager-mobile');
      const { page: finance } = await session(a.finance, '/business/payables');
      await decide(finance, '预算已复核，按实际入库结算', 'finance-review');
      await tab(purchasing, '采购单');
      await by(purchasing, 'do-place').click();
      await by(purchasing, 'action-note').fill('已与供应商确认两批到货');
      await save(purchasing);
      await seen(purchasing, '待收货');
      await screenshot(purchasing, 'placed');
      console.log('Posting deliveries and matching offline vouchers');
      await tab(warehouse, '收发任务');
      await seen(warehouse, purchase);
      assert.ok(
        !(await warehouse.locator('main').innerText()).includes('10,000'),
      );
      await post(warehouse, 'receive', '4', '第一批验收入库');
      await seen(warehouse, '部分到货');
      await screenshot(warehouse, 'warehouse');
      await book(finance, 'FIN-001', '4000');
      await post(warehouse, 'receive', '6', '尾批验收入库');
      await seen(warehouse, '已收齐');
      await book(finance, 'FIN-002', '6000');
      const payments = await checkExport(finance, 'payables');
      assert.equal(payments.length, 2);
      assert.equal(payments[1][0], purchase);
      assert.deepEqual(payments[1].slice(-3), ['10000.00', '10000.00', '0.00']);
      await by(finance, 'view').click();
      await seen(finance, 'FIN-002');
      await screenshot(finance, 'paid');
      await post(warehouse, 'ship', '10', '已按合同发货');
      await seen(warehouse, '已发齐');
      await tab(warehouse, '库存流水');
      await seen(warehouse, shipment);
      const movements = await checkExport(warehouse, 'movements');
      assert.equal(movements.length, 4);
      assert.deepEqual(
        movements.slice(1).map((r) => [r[2], r[9], r[10]]),
        [
          [shipment, '-10.00', '0.00'],
          [purchase, '6.00', '10.00'],
          [purchase, '4.00', '4.00'],
        ],
      );
      await screenshot(warehouse, 'movements');
      await tab(warehouse, '库存余额');
      await by(warehouse, 'minimum').click();
      await by(warehouse, 'stock-quantity').fill('3');
      await by(warehouse, 'stock-note').fill('备货线设为三套');
      await save(warehouse);
      await seen(warehouse, '需补货');
      await mobile(warehouse);
      await by(warehouse, 'minimum').waitFor();
      await screenshot(warehouse, 'inventory-mobile');
      const stocks = await supply.listStocks(a.warehouse.token);
      assert.equal(stocks.items[0].onHand, '0.00');
      assert.equal(stocks.items[0].low, true);
      assert.equal((await supply.listMovements(a.warehouse.token)).total, 3);
      assert.equal(
        (await supply.listPayables(a.finance.token)).items[0].paid,
        '10000.00',
      );
      await sales.reload();
      await seen(sales, '已发齐');
      await by(sales, 'view').click();
      await by(sales, 'show-receivables').waitFor();
      await screenshot(sales, 'shipped');
      await by(sales, 'show-receivables').click();
      await by(sales, 'receivable-filter')
        .filter({ hasText: contract.number })
        .waitFor();
      assert.equal(
        new URL(sales.url()).searchParams.get('contractId'),
        contract.id,
      );
      await collect(sales);
      const paid = (
        await supply.listSales(a.sales.token, { contractId: contract.id })
      ).items[0];
      assert.equal(paid.collected, '13500.00');
      assert.equal(paid.receivable, '13500.00');
      await sales.goto('/business/fulfillment');
      await by(sales, 'view').click();
      await seen(sales, '已回款');
      await screenshot(sales, 'collected');
      await sales.goto('/business/contracts');
      await by(sales, 'crm-complete').click();
      await by(sales, 'crm-complete').waitFor({ state: 'hidden' });
      assert.equal(
        (
          await smoke.clients.businessCommerce.getContract(
            a.sales.token,
            contract.id,
          )
        ).status,
        'completed',
      );
      await purchasing.evaluate(() =>
        localStorage.setItem('umi_locale', 'en-US'),
      );
      await purchasing.reload();
      await seen(purchasing, 'Purchases');
      await by(purchasing, 'view').click();
      await seen(purchasing, 'Order value');
      await screenshot(purchasing, 'purchase-en');
      const { page: other } = await session(a.other);
      await other.goto('/business/procurement');
      await by(other, 'new').waitFor();
      await other.locator('.ant-empty').first().waitFor();
      assert.equal(await by(other, 'detail').count(), 0);
      assert.ok(!(await other.locator('main').innerText()).includes(purchase));
      console.log(
        'PASS real Chromium, quote → contract → fulfillment → procurement → OA → receipts → settlement → shipment → low stock → collection, two companies, mobile, en-US, XLSX and restricted controls.',
      );
    },
    '/business',
  );
}).catch((error: unknown) => {
  console.error(
    error instanceof HttpStatusError ? error.message.split(': ')[0] : error,
  );
  process.exitCode = 1;
});
