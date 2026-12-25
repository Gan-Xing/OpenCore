import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { parseStudioTemplate } from '@opencore/sdk';
import { HttpStatusError } from './runtime';
import { studio } from './studio-fixture';
import {
  withTemplateActors,
  type TemplateActors,
  equipmentValues,
  supplierValues,
  purchaseValues,
} from './template-fixture';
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
  type BrowserSession,
} from './studio-browser';

async function selectAssignment(
  page: Page,
  key: string,
  value: string,
  mode: 'single' | 'multiple',
) {
  const field = by(page, key);
  const search = field.getByRole('combobox');
  const popup = page.locator('.ant-select-dropdown:visible');
  await popup.first().waitFor({ state: 'hidden' });
  await field.click();
  await search.fill(value);
  // A popup at the bottom of the modal may move while the approval rows
  // settle. Choose the matching active result and verify the bound label.
  await popup
    .locator('.ant-select-item-option-active:visible')
    .filter({ hasText: value })
    .waitFor();
  await search.press('Enter');
  const selected = field.getByText(value, { exact: false });
  await selected.waitFor();
  if (mode === 'multiple') await search.press('Escape');
  await popup.first().waitFor({ state: 'hidden' });
  await selected.waitFor();
}

function time(name: string, start: number) {
  const seconds = (Date.now() - start) / 1000;
  console.log('Template setup in Chromium (' + name + '): ' + seconds + ' s');
  assert.ok(seconds < 600, 'Standard setup must take less than ten minutes');
}

async function configure(page: Page, code: string, company: 'a' | 'b') {
  const label = company === 'a' ? 'builtin-' + code : 'company-factory_assets';
  await click(page, 'template-install-' + label);
  const apply = by(page, 'template-apply');
  assert.ok(await apply.isDisabled());
  if (company === 'b') {
    await input(page, 'template-code', 'equipment');
    await input(page, 'template-name', '乙厂设备台账');
    await by(page, 'template-scope')
      .getByText('本人创建', { exact: false })
      .click();
  }
  await selectAssignment(
    page,
    'template-writers',
    company === 'a' ? 'Studio maker' : 'Studio buyer',
    'multiple',
  );
  await selectAssignment(
    page,
    'template-readers',
    company === 'a' ? 'Studio reviewer' : 'Studio lead',
    'multiple',
  );
  await selectAssignment(
    page,
    'template-approver-0',
    company === 'a' ? 'reviewer' : 'lead',
    'single',
  );
  if (code === 'purchase_request')
    await selectAssignment(page, 'template-approver-1', 'Owner a', 'single');
  if (code === 'equipment') await picture(page, 'templates-bind-' + company);
  await apply.click();
  await by(page, 'template-origin').waitFor();
  await by(page, 'row-new').waitFor();
  assert.ok((await by(page, 'template-origin').innerText()).includes('v1'));
}

async function publishPackage(page: Page, version: number) {
  await click(page, 'template-create');
  await input(page, 'template-publish-code', 'factory_assets');
  await click(page, 'template-publish-confirm');
  const target = 'template-export-company-factory_assets';
  await by(page, target).waitFor();
  if (version === 1) return download(page, target, '.opencore.json');
  await click(page, target);
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page
      .locator('.ant-dropdown:visible')
      .getByText('导出模板 v' + version, { exact: true })
      .click(),
  ]);
  const saved = await file.path();
  assert.ok(saved);
  return readFile(saved);
}

async function importPackage(page: Page, buffer: Buffer, version: number) {
  await click(page, 'templates');
  await by(page, 'template-file').setInputFiles({
    name: 'assets.opencore.json',
    mimeType: 'application/json',
    buffer,
  });
  await click(page, 'template-import-confirm');
  await by(page, 'template-import-confirm').waitFor({ state: 'hidden' });
  await by(page, 'template-company-factory_assets')
    .getByText('factory_assets · v' + version, { exact: true })
    .waitFor();
}

async function record(
  page: Page,
  values: Record<string, string | number | boolean>,
) {
  await click(page, 'row-new');
  for (const [key, v] of Object.entries(values)) {
    if (['state', 'category', 'preferred'].includes(key))
      await option(
        page,
        'value-' + key,
        typeof v === 'boolean' ? (v ? '是' : '否') : String(v),
      );
    else await input(page, 'value-' + key, String(v));
  }
  await click(page, 'row-save');
  await by(page, 'row-save').waitFor({ state: 'hidden' });
  await by(page, 'row-detail').waitFor();
  await action(page, 'submit', '申请审核');
}

async function openApp(page: Page, code: string) {
  await page.goto('/dashboard');
  await click(page, 'quick-menu');
  await click(page, 'quick-' + code);
  await by(page, 'module-' + code).waitFor();
  assert.ok(page.url().endsWith('/tools/studio?code=' + code));
}

async function verifyCompanies(a: TemplateActors, session: BrowserSession) {
  const first = await session(a.owner);
  const page = first.page;
  await by(page, 'templates').waitFor();
  const start = Date.now();
  await click(page, 'templates');
  await by(page, 'template-builtin-equipment').waitFor();
  await picture(page, 'templates-library');
  await configure(page, 'equipment', 'a');
  time('A - built-in equipment', start);
  const staff = (await session(a.maker)).page;
  await openApp(staff, 'equipment');
  for (const key of ['templates', 'edit', 'template-origin', 'template-create'])
    assert.equal(await by(staff, key).count(), 0);
  await record(staff, equipmentValues);
  const supervisor = (await session(a.reviewer)).page;
  await openApp(supervisor, 'equipment');
  await supervisor.setViewportSize({ width: 390, height: 844 });
  const card = by(supervisor, 'record-card');
  await card.getByText(equipmentValues.serial, { exact: true }).waitFor();
  await card.evaluate((element) =>
    element.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  assert.ok((await card.innerText()).includes(equipmentValues.name));
  assert.ok(
    await card.evaluate((record) => {
      const box = record.getBoundingClientRect();
      return (
        record.scrollWidth <= record.clientWidth + 1 &&
        box.left >= 0 &&
        box.right <= window.innerWidth &&
        box.top >= 0 &&
        box.bottom <= window.innerHeight
      );
    }),
    'A phone must show record identity, status and review actions without lateral scrolling',
  );
  await picture(supervisor, 'templates-phone-approval');
  await action(supervisor, 'approve', '甲厂验收通过');
  await supervisor.setViewportSize({ width: 1440, height: 990 });
  await staff.reload();
  await by(staff, 'records')
    .getByText('已通过', { exact: true })
    .first()
    .waitFor();
  await click(staff, 'report');
  await by(staff, 'report-result')
    .getByText('12800', { exact: true })
    .first()
    .waitFor();
  await picture(staff, 'templates-report');
  await download(staff, 'export-xlsx', '.xlsx');
  const hidden = (await session(a.observer)).page;
  await by(hidden, 'refresh').waitFor();
  assert.equal(await by(hidden, 'module-equipment').count(), 0);
  await click(hidden, 'quick-menu');
  await hidden.getByText('暂无可用的业务应用').waitFor();
  assert.equal(await by(hidden, 'quick-equipment').count(), 0);
  await hidden.close();
  const transfer = await publishPackage(page, 1);
  const file = parseStudioTemplate(JSON.parse(transfer.toString()));
  assert.equal(file.version, 1);
  for (const value of [
    a.reviewer.id,
    a.owner.id,
    equipmentValues.notes,
    'approverId',
    'readRoles',
    'maker',
  ])
    assert.ok(!transfer.toString().includes(value));

  const second = await session(a.other);
  const target = second.page;
  await by(target, 'templates').waitFor();
  const began = Date.now();
  await importPackage(target, transfer, 1);
  await configure(target, 'equipment', 'b');
  assert.equal(await by(target, 'row-detail').count(), 0);
  await click(target, 'edit');
  await field(target, 'text', 'line', '生产线', false);
  await click(target, 'tab-steps');
  await click(target, 'add-step');
  await input(target, 'step-name-1', '乙厂复核');
  await option(target, 'step-approver-1', 'Owner b');
  await option(target, 'condition-1', '设备原值');
  await option(target, 'operator-1', '大于或等于');
  await input(target, 'condition-value-1', '10000');
  await publish(target);
  time('B - import, rebind and customize equipment', began);
  const buyer = (await session(a.buyer)).page;
  await openApp(buyer, 'equipment');
  await record(buyer, {
    ...equipmentValues,
    name: '乙厂测试设备',
    line: '试产三线',
  });
  const assigned = (await session(a.lead)).page;
  await openApp(assigned, 'equipment');
  await action(assigned, 'approve', '初审完成');
  await target.reload();
  await action(target, 'approve', '乙厂复核完成');
  await by(target, 'records')
    .getByText('已通过', { exact: true })
    .first()
    .waitFor();
  await by(target, 'show-columns').waitFor();
  const summary = by(target, 'records');
  assert.equal(await summary.getAttribute('data-view'), 'summary');
  assert.ok(
    await summary.evaluate((table) =>
      Array.from(table.querySelectorAll('.ant-table-content')).every(
        (el) => el.scrollWidth <= el.clientWidth + 1,
      ),
    ),
    'Default columns fit the record panel',
  );
  await picture(target, 'templates-second-company');
  await click(target, 'show-columns');
  await summary.getByText('试产三线', { exact: true }).waitFor();
  assert.equal(await summary.getAttribute('data-view'), 'all');
  await click(target, 'show-columns');
  await summary
    .getByText('试产三线', { exact: true })
    .waitFor({ state: 'hidden' });
  assert.equal(await summary.getAttribute('data-view'), 'summary');
  const installed = (await studio.catalog(second.token)).modules[0];
  assert.equal(installed.definition.scope, 'own');
  assert.equal(installed.definition.steps[0].approverId, a.lead.id);
  assert.equal(installed.definition.steps[1].approverId, a.other.id);
  assert.equal(
    (await studio.list(second.token, installed.id)).items[0].history.length,
    3,
  );
  return { page, target, staff, supervisor, first, second, buyer, installed };
}

type Companies = Awaited<ReturnType<typeof verifyCompanies>>;
async function verifyUpgrade({
  page,
  target,
  buyer,
  second,
  installed,
}: Companies) {
  await click(page, 'template-back');
  await click(page, 'edit');
  await field(page, 'date', 'inspection', '下次点检日期', false);
  await publish(page);
  const v2 = await publishPackage(page, 2);
  assert.equal(parseStudioTemplate(JSON.parse(v2.toString())).version, 2);
  await importPackage(target, v2, 2);
  await click(target, 'template-upgrade-equipment');
  await by(target, 'template-changes')
    .getByText('下次点检日期', { exact: false })
    .waitFor();
  await picture(target, 'templates-upgrade');
  await click(target, 'template-apply');
  await by(target, 'template-origin').getByText(/v2/).waitFor();
  await by(target, 'row-detail').waitFor();
  await click(target, 'row-detail');
  await by(target, 'details')
    .getByText('乙厂复核完成', { exact: false })
    .waitFor();
  await by(target, 'details')
    .getByText('试产三线', { exact: true })
    .first()
    .waitFor();
  await picture(target, 'templates-preserved');
  await target.keyboard.press('Escape');
  await by(target, 'details').waitFor({ state: 'hidden' });
  const updated = (await studio.catalog(second.token)).modules[0];
  assert.equal(updated.template?.template.version, 2);
  assert.equal(updated.version, installed.version + 1);
  assert.equal(updated.definition.scope, 'own');
  assert.deepEqual(updated.definition.steps, installed.definition.steps);
  assert.deepEqual(
    updated.definition.fields.slice(-2).map((f) => f.key),
    ['line', 'inspection'],
  );
  await confirm(target, 'disable');
  await by(target, 'enable').waitFor();
  await confirm(target, 'uninstall');
  await by(target, 'install').waitFor();
  await click(buyer, 'quick-menu');
  await buyer.getByText('暂无可用的业务应用').waitFor();
  assert.equal(await by(buyer, 'quick-equipment').count(), 0);
  await click(buyer, 'quick-menu');
  await confirm(target, 'install');
  await by(target, 'enable').waitFor();
  await confirm(target, 'enable');
  await by(target, 'row-detail').waitFor();
  await openApp(buyer, 'equipment');
  await by(buyer, 'records')
    .getByText('乙厂测试设备', { exact: true })
    .first()
    .waitFor();
  const after = await studio.list(second.token, installed.id);
  assert.equal(after.total, 1);
  assert.equal(after.items[0].history.length, 3);
  assert.equal(after.items[0].values.line, '试产三线');
}

async function verifyOtherTemplates({
  page,
  staff,
  supervisor,
  first,
}: Companies) {
  await click(page, 'template-back');
  for (const code of ['supplier', 'purchase_request']) {
    await click(page, 'templates');
    await configure(page, code, 'a');
    await openApp(staff, code);
    await record(staff, code === 'supplier' ? supplierValues : purchaseValues);
    await openApp(supervisor, code);
    await action(supervisor, 'approve', '主管审核');
    await page.reload();
    if (code === 'purchase_request') {
      await click(page, 'module-purchase_request');
      await action(page, 'approve', '财务复核');
      await by(page, 'records')
        .getByText('已通过', { exact: true })
        .first()
        .waitFor();
      await click(page, 'row-detail');
      await by(page, 'details')
        .getByText('财务复核', { exact: false })
        .first()
        .waitFor();
      await picture(page, 'templates-purchase');
      await page.keyboard.press('Escape');
      await by(page, 'details').waitFor({ state: 'hidden' });
    } else {
      await click(page, 'module-supplier');
      await by(page, 'records')
        .getByText('已通过', { exact: true })
        .first()
        .waitFor();
      await download(page, 'export-xlsx', '.xlsx');
    }
    const module = (await studio.catalog(first.token)).modules.find(
      (m) => m.code === code,
    );
    assert.ok(module);
    assert.deepEqual(module.definition.writeRoles, ['maker']);
    assert.deepEqual([...module.definition.readRoles].sort(), [
      'maker',
      'reviewer',
    ]);
    const rows = await studio.list(first.token, module.id);
    assert.equal(rows.items[0].status, 'approved');
    assert.equal(rows.items[0].history.length, code === 'supplier' ? 2 : 3);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await click(page, 'templates');
  await by(page, 'template-builtin-equipment').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await picture(page, 'templates-mobile');
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    'Template library must fit mobile',
  );
  await click(page, 'template-install-builtin-equipment');
  await by(page, 'template-apply').waitFor();
  assert.equal(await by(page, 'template-code').inputValue(), 'equipment_2');
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= window.innerWidth + 1 &&
        Array.from(document.querySelectorAll('.ant-modal-body')).every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
    ),
    'Installer must fit mobile',
  );
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 990 });
  await page.evaluate(() => localStorage.setItem('umi_locale', 'en-US'));
  await page.reload();
  await click(page, 'templates');
  assert.match(
    await by(page, 'template-install-builtin-supplier').innerText(),
    /Install another/,
  );
}

async function main() {
  await withTemplateActors(async (actors, password) => {
    await withStudioBrowser(password, async (session) => {
      console.log('==> templates.browser.company-configurations');
      const companies = await verifyCompanies(actors, session);
      console.log('==> templates.browser.upgrade-and-recovery');
      await verifyUpgrade(companies);
      console.log('==> templates.browser.supplier-and-purchase');
      await verifyOtherTemplates(companies);
      console.log(
        'Template browser acceptance passed: installation, role rebind, menu, records, export, upgrade, approvals, reinstall, mobile and English.',
      );
    });
  });
}
void main().catch((e) => {
  console.error(e instanceof HttpStatusError ? e.message.split(': ')[0] : e);
  process.exitCode = 1;
});
