import { strict as assert } from 'node:assert';
import type { Page } from 'playwright-core';
import { HttpStatusError } from './runtime';
import { studio, withStudioActors } from './studio-fixture';
import {
  by,
  click,
  input,
  option,
  confirm,
  picture,
  field,
  publish,
  download,
  action,
  withStudioBrowser,
} from './studio-browser';

async function configure(page: Page) {
  await click(page, 'new');
  await input(page, 'name', '设备台账');
  await input(page, 'code', 'equipment');
  await field(page, 'text', 'serial', '设备编号', true, true);
  await field(page, 'select', 'site', '车间');
  await input(page, 'field-options', '装配车间\n检测车间');
  await field(page, 'number', 'cost', '采购金额');
  await input(page, 'field-min', '0');
  await picture(page, '01-fields');
  await click(page, 'tab-steps');
  await click(page, 'add-step');
  await input(page, 'step-name-0', '主管审核');
  await option(page, 'step-approver-0', 'reviewer');
  await click(page, 'add-step');
  await input(page, 'step-name-1', '大额复核');
  await option(page, 'step-approver-1', 'Owner a');
  await option(page, 'condition-1', '采购金额');
  await option(page, 'operator-1', '大于或等于');
  await input(page, 'condition-value-1', '10000');
  await by(page, 'step-name-1').focus();
  await picture(page, '02-steps');
  await click(page, 'tab-reports');
  await click(page, 'add-report');
  await input(page, 'report-name-0', '各车间采购金额');
  await option(page, 'group-0', '车间');
  await option(page, 'sum-0', '采购金额');
  await click(page, 'tab-preview');
  await input(page, 'value-serial', '预览不会写入');
  await option(page, 'value-site', '检测车间');
  await input(page, 'value-cost', '30');
  await click(page, 'test-form');
  await publish(page);
  const def = JSON.parse(
    (await download(page, 'download-definition', '.json')).toString(),
  );
  assert.equal(def.steps[1].condition.value, 10000);
  assert.equal(def.fields[0].unique, true);
  assert.equal(def.reports[0].groupBy, 'site');
}
async function equipment(page: Page, reviewer: Page, token: string) {
  await configure(page);
  const [mod] = (await studio.catalog(token)).modules;
  assert.equal((await studio.list(token, mod.id)).total, 0);
  await click(page, 'row-new');
  await click(page, 'row-save');
  await page.locator('.ant-form-item-explain-error').first().waitFor();
  await input(page, 'value-serial', 'CNC-2026-001');
  await option(page, 'value-site', '装配车间');
  await input(page, 'value-cost', '12500');
  await click(page, 'row-save');
  const rows = by(page, 'records');
  await rows.getByText('CNC-2026-001', { exact: true }).first().waitFor();
  await action(page, 'submit', '首批设备采购');
  await reviewer.goto('/tools/studio?code=equipment');
  await by(reviewer, 'filter-assigned').check();
  await by(reviewer, 'return').waitFor();
  for (const key of ['new', 'edit', 'row-edit', 'row-new', 'export-xlsx'])
    assert.equal(await by(reviewer, key).count(), 0);
  await action(reviewer, 'return', '请核对采购金额');
  await page.reload();
  await rows.getByText('已退回', { exact: true }).first().waitFor();
  await click(page, 'row-edit');
  await input(page, 'value-cost', '12800');
  await click(page, 'row-save');
  await by(page, 'row-save').waitFor({ state: 'hidden' });
  await action(page, 'submit', '已核对含税价');
  await reviewer.reload();
  await action(reviewer, 'approve', '主管确认');
  await page.reload();
  await action(page, 'approve', '预算已核准');
  await rows.getByText('已通过', { exact: true }).first().waitFor();
  assert.equal(await by(page, 'row-edit').count(), 0);
  await click(page, 'row-detail');
  const detail = by(page, 'details');
  await detail.getByText('预算已核准', { exact: false }).first().waitFor();
  for (const v of ['请核对采购金额', '已核对含税价', '主管确认'])
    assert.ok((await detail.innerText()).includes(v));
  await picture(page, '03-history');
  await page.keyboard.press('Escape');
  await detail.waitFor({ state: 'hidden' });
  await input(page, 'filter-search', 'NO-SUCH-EQUIPMENT');
  await click(page, 'filter-apply');
  await by(page, 'row-detail').waitFor({ state: 'hidden' });
  await click(page, 'filter-reset');
  await by(page, 'row-detail').waitFor();
  await click(page, 'report');
  await by(page, 'report-result')
    .getByText('12800', { exact: true })
    .first()
    .waitFor();
  await picture(page, '04-summary');
  assert.match(
    (await download(page, 'export-csv', '.csv')).toString(),
    /CNC-2026-001/,
  );
  await click(page, 'edit');
  await field(page, 'date', 'inspected', '上次点检日期', false);
  await publish(page);
  await rows.getByText('CNC-2026-001', { exact: true }).first().waitFor();
  assert.equal((await studio.versions(token, mod.id)).length, 2);
  const saved = await studio.list(token, mod.id);
  assert.equal(saved.total, 1);
  assert.equal(saved.items[0].status, 'approved');
  assert.equal(saved.items[0].values.cost, 12800);
  assert.equal(saved.items[0].history.length, 5);
}

async function suppliers(page: Page, token: string) {
  await by(page, 'new').waitFor();
  assert.equal(await by(page, 'module-equipment').count(), 0);
  await click(page, 'new');
  await input(page, 'name', '供应商名录');
  await input(page, 'code', 'supplier');
  await field(page, 'textarea', 'note', '合作备注', false);
  await field(page, 'text', 'supplier_name', '供应商名称', true, true);
  await click(page, 'field-up-1');
  await publish(page);
  const [mod] = (await studio.catalog(token)).modules;
  assert.equal(mod.definition.fields[0].key, 'supplier_name');
  await click(page, 'row-new');
  const vendor = '蓝桥精密部件';
  await input(page, 'value-supplier_name', vendor);
  await input(page, 'value-note', '月结，交付前复检');
  await click(page, 'row-save');
  const table = by(page, 'records');
  const row = table.getByText(vendor, { exact: true }).first();
  await row.waitFor();
  const book = await download(page, 'export-xlsx', '.xlsx');
  await confirm(page, 'row-delete');
  await row.waitFor({ state: 'hidden' });
  await click(page, 'import');
  await download(page, 'template', '.xlsx');
  const upload = () =>
    by(page, 'import-file').setInputFiles({
      name: 'supplier.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: book,
    });
  await upload();
  await by(page, 'import-preview')
    .getByText(vendor, { exact: true })
    .first()
    .waitFor();
  assert.equal((await studio.list(token, mod.id)).total, 0);
  await picture(page, '05-import');
  await click(page, 'import-confirm');
  await row.waitFor();
  await click(page, 'import');
  await upload();
  await by(page, 'import-errors').waitFor();
  assert.ok(await by(page, 'import-confirm').isDisabled());
  await page.keyboard.press('Escape');
  await by(page, 'import-errors').waitFor({ state: 'hidden' });
  await confirm(page, 'disable');
  await by(page, 'enable').waitFor();
  await by(page, 'records').waitFor({ state: 'hidden' });
  await confirm(page, 'uninstall');
  await by(page, 'install').waitFor();
  await confirm(page, 'install');
  await by(page, 'install').waitFor({ state: 'hidden' });
  if ((await studio.catalog(token)).modules[0].status === 'disabled')
    await confirm(page, 'enable');
  await row.waitFor();
  assert.equal((await studio.list(token, mod.id)).total, 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await row.waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await picture(page, '06-mobile');
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    'Studio must fit a phone viewport',
  );
  await page.setViewportSize({ width: 1440, height: 990 });
  await page.evaluate(() => localStorage.setItem('umi_locale', 'en-US'));
  await page.reload();
  await row.waitFor();
  assert.match(await by(page, 'new').innerText(), /New module/i);
  await picture(page, '07-suppliers');
}

async function main() {
  await withStudioActors(async ({ owner, other, reviewer }, password) => {
    await withStudioBrowser(password, async (session) => {
      const a = await session(owner);
      const review = await session(reviewer);
      console.log('==> studio.admin.design-approval');
      await equipment(a.page, review.page, a.token);
      const b = await session(other);
      console.log('==> studio.admin.independent-supplier');
      await suppliers(b.page, b.token);
      await a.page.reload();
      await by(a.page, 'module-equipment').waitFor();
      assert.equal(await by(a.page, 'module-supplier').count(), 0);
      console.log(
        'Studio browser acceptance passed (two companies, three sessions, forms, review, reports, import, upgrade, reinstall, mobile, English).',
      );
    });
  });
}
void main().catch((error) => {
  console.error(
    error instanceof HttpStatusError ? error.message.split(': ')[0] : error,
  );
  process.exitCode = 1;
});
