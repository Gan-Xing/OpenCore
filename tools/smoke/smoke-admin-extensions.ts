import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseExtension, type StudioModule } from '@opencore/sdk';
import type { Page } from 'playwright-core';
import { HttpStatusError } from './runtime';
import { studio } from './studio-fixture';
import {
  v1,
  v2,
  withExtensionActors,
  draft,
  expense,
  type ExtensionActors,
} from './extension-fixture';
import { readSupplySheet } from './supply-workbook';
import {
  by,
  click,
  picture,
  selectAssignment,
  action,
  confirm,
  input,
  option,
  download,
  withStudioBrowser,
  type BrowserSession,
} from './studio-browser';

async function upload(page: Page, manifest: unknown) {
  await by(page, 'ext-upload').setInputFiles({
    name: 'expenses.ocx.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(manifest)),
  });
}
async function close(page: Page, test: string) {
  await page.keyboard.press('Escape');
  await by(page, test).waitFor({ state: 'hidden' });
}
async function fits(page: Page) {
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= window.innerWidth + 1 &&
        [
          ...document.querySelectorAll(
            '.ant-drawer-body,.ant-drawer-footer,.ant-modal-body,.ant-modal-footer',
          ),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
    ),
    'The page and dialogs must fit the viewport',
  );
}
async function assign(page: Page) {
  await selectAssignment(page, 'ext-writers', 'Studio maker', 'multiple');
  for (const role of ['reviewer', 'finance', 'auditor', 'observer'])
    await selectAssignment(page, 'ext-readers', 'Studio ' + role, 'multiple');
  await selectAssignment(page, 'ext-slot-lead', 'reviewer', 'single');
  await selectAssignment(page, 'ext-slot-finance', 'finance', 'single');
  await selectAssignment(page, 'ext-slot-audit', 'finance', 'single');
  assert.equal(await by(page, 'ext-check').isDisabled(), true);
  await selectAssignment(page, 'ext-slot-audit', 'auditor', 'single');
  assert.equal(await by(page, 'ext-check').isEnabled(), true);
}
async function install(page: Page) {
  await click(page, 'extensions');
  await by(page, 'ext-starter').waitFor();
  await picture(page, 'extension-center');
  await upload(page, {
    ...v1,
    engine: { min: '99.0.0', maxExclusive: '100.0.0' },
  });
  await by(page, 'ext-error').waitFor();
  assert.equal(await by(page, 'ext-check').count(), 0);
  await upload(page, v1);
  await by(page, 'ext-check').waitFor();
  assert.ok(await by(page, 'ext-check').isDisabled());
  await assign(page);
  const digest = createHash('sha256').update(JSON.stringify(v1)).digest('hex');
  assert.ok((await by(page, 'ext-digest').innerText()).includes(digest));
  await by(page, 'ext-compare').fill('0'.repeat(64));
  assert.equal(await by(page, 'ext-check').isDisabled(), true);
  await by(page, 'ext-compare').fill(digest.toUpperCase());
  assert.equal(await by(page, 'ext-check').isEnabled(), true);
  await picture(page, 'extension-bind');
  await click(page, 'ext-check');
  await by(page, 'ext-preview').waitFor();
  await click(page, 'ext-apply');
  await by(page, 'ext-item-expenses')
    .getByText(/v1\.0\.0/)
    .waitFor();
  await by(page, 'ext-open-expenses').waitFor();
  const file = await download(page, 'ext-download-expenses', '.ocx.json');
  assert.deepEqual(parseExtension(JSON.parse(file.toString('utf8'))), v1);
  await upload(page, v1);
  await by(page, 'ext-error')
    .getByText(/只能安装更高版本/)
    .waitFor();
  await click(page, 'ext-open-expenses');
  await by(page, 'extension-origin').waitFor();
  for (const key of ['edit', 'template-create', 'download-definition'])
    assert.equal(await by(page, key).count(), 0);
}
async function submit(page: Page) {
  await page.goto('/dashboard');
  await click(page, 'quick-menu');
  await click(page, 'quick-expenses');
  await by(page, 'extension-origin').waitFor();
  for (const key of ['extensions', 'flow', 'edit', 'manage-extension'])
    assert.equal(await by(page, key).count(), 0);
  assert.ok(page.url().endsWith('?code=expenses'));
  await click(page, 'row-new');
  const values = expense('BX-2026-1001', 6150.25, '差旅', '2026-10-05');
  for (const [key, value] of Object.entries(values)) {
    if (key === 'receipt') continue;
    if (key === 'category') await option(page, 'value-category', String(value));
    else await input(page, 'value-' + key, String(value));
  }
  await by(page, 'condition-hint-receipt').waitFor();
  await click(page, 'row-save');
  await page
    .locator('.ant-modal .ant-form-item-explain-error')
    .first()
    .waitFor();
  await input(page, 'value-receipt', String(values.receipt));
  await click(page, 'row-save');
  await by(page, 'row-save').waitFor({ state: 'hidden' });
  await click(page, 'submit');
  const plan = by(page, 'review-plan');
  await plan.waitFor();
  assert.match(await by(page, 'review-record').innerText(), /6150.25/);
  assert.match(await plan.innerText(), /finance.*auditor/);
  await input(page, 'comment', '请审批本次现场验收差旅费用。');
  await picture(page, 'extension-submit');
  await click(page, 'transition-save');
  await by(page, 'votes').filter({ hasText: /0\/1/ }).waitFor();
}
async function upgrade(page: Page) {
  await click(page, 'manage-extension');
  await click(page, 'ext-starter');
  await click(page, 'ext-check');
  const pre = by(page, 'ext-preview');
  await pre.waitFor();
  assert.match(await pre.innerText(), /project/);
  assert.match(await pre.innerText(), /1\.0\.0\s*→\s*1\.1\.0/);
  await picture(page, 'extension-upgrade');
  await click(page, 'ext-apply');
  await by(page, 'ext-item-expenses')
    .getByText(/v1\.1\.0/)
    .waitFor();
  await click(page, 'ext-open-expenses');
  await by(page, 'votes').filter({ hasText: /1\/2/ }).waitFor();
}
async function verifyReview(
  session: BrowserSession,
  a: ExtensionActors,
  owner: Page,
) {
  const maker = (await session(a.maker)).page;
  await submit(maker);
  const lead = (await session(a.reviewer)).page;
  await lead.setViewportSize({ width: 390, height: 844 });
  await by(lead, 'record-card').waitFor();
  assert.match(await by(lead, 'record-card').innerText(), /6150.25/);
  await fits(lead);
  await click(lead, 'return');
  assert.ok(await by(lead, 'transition-save').isDisabled());
  await close(lead, 'transition-save');
  await action(lead, 'approve', '预算核对完成');
  const audit = (await session(a.audit)).page;
  await audit.setViewportSize({ width: 390, height: 844 });
  await by(audit, 'filter-assigned').check();
  await by(audit, 'approve').waitFor();
  await by(audit, 'record-card').evaluate((el) =>
    el.scrollIntoView({ behavior: 'instant', block: 'center' }),
  );
  await fits(audit);
  await picture(audit, 'extension-mobile');
  await action(audit, 'approve', '报销依据齐全');
  await by(audit, 'approve').waitFor({ state: 'hidden' });
  await upgrade(owner);
  await click(owner, 'reassign');
  assert.match(await by(owner, 'reassign-from').innerText(), /finance/);
  await selectAssignment(owner, 'reassign-to', 'delegate', 'single');
  assert.ok(await by(owner, 'reassign-save').isDisabled());
  await input(owner, 'reassign-reason', '财务人员出差，委托同事复核。');
  await click(owner, 'reassign-save');
  await by(owner, 'reassign-save').waitFor({ state: 'hidden' });
  const delegate = (await session(a.delegate)).page;
  await by(delegate, 'votes').waitFor();
  assert.equal(await by(delegate, 'manage-extension').count(), 0);
  assert.equal(await by(delegate, 'flow').count(), 0);
  await action(delegate, 'approve', '票据与金额已核对。');
  await maker.reload();
  await click(maker, 'row-detail');
  const detail = by(maker, 'details');
  await detail.getByText('已通过', { exact: true }).waitFor();
  assert.match(await detail.innerText(), /finance.*→.*delegate/);
  assert.match(await detail.innerText(), /2\/2/);
  await by(maker, 'details')
    .getByText('票据与金额已核对。', { exact: true })
    .evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await picture(maker, 'extension-history');
  await close(maker, 'details');
  await owner.reload();
  await by(owner, 'records').getByText('已通过', { exact: true }).waitFor();
}

async function settings(page: Page, token: string) {
  await click(page, 'flow');
  await by(page, 'flow-source').getByText('企业自定义').click();
  await input(page, 'flow-name-1', '大额支出复核');
  await option(page, 'flow-mode-1', '指定人数通过');
  await selectAssignment(page, 'flow-members-1', 'delegate', 'multiple');
  await input(page, 'flow-required-1', '2');
  await input(page, 'flow-value-1-0', '2000');
  await by(page, 'flow-stage-1').evaluate((el) =>
    el.scrollIntoView({ behavior: 'instant', block: 'center' }),
  );
  await picture(page, 'extension-workflow');
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.setViewportSize({ width: 1440, height: 990 });
  await click(page, 'flow-save');
  await by(page, 'flow-save').waitFor({ state: 'hidden' });
  await by(page, 'flow').waitFor();
  const m = (await studio.catalog(token)).modules[0];
  const stage = m.features?.workflow?.stages[1];
  assert.equal(stage?.mode, 'quorum');
  assert.equal(stage.required, 2);
  assert.equal(stage.reviewers.length, 3);
  assert.equal(stage.when?.conditions[0].value, 2000);
  return m;
}
async function populate(a: ExtensionActors, m: StudioModule) {
  const cases: [string, number, string, string][] = [
    ['0901', 125.5, '办公', '09-05'],
    ['0902', 2800, '培训', '09-08'],
    ['1002', 210.15, '差旅', '10-11'],
    ['1003', 639.1, '办公', '10-11'],
    ['1004', 960, '培训', '10-12'],
    ['1101', 2610.7, '差旅', '11-03'],
    ['1102', 320, '办公', '11-09'],
    ['1103', 640.5, '培训', '11-17'],
    ['1201', 3806.5, '差旅', '12-02'],
    ['1202', 169, '办公', '12-02'],
    ['1203', 220, '培训', '12-11'],
  ];
  for (const [no, amount, category, day] of cases) {
    const row = await draft(
      a.maker,
      m,
      expense('BX-2026-' + no, amount, category, '2026-' + day),
    );
    if (no === '1101' || no === '1203' || no === '1002') {
      const { stages } = await studio.reviewPlan(a.maker.token, m.id, row.id);
      assert.equal(stages.length, no === '1002' ? 1 : 2);
      if (stages[1]) assert.equal(stages[1].required, 2);
    }
  }
  const total =
    (615025 + cases.reduce((sum, r) => sum + Math.round(r[1] * 100), 0)) / 100;
  return total;
}
async function reporting(page: Page, token: string, total: number) {
  await page.reload();
  await click(page, 'pivot');
  await by(page, 'pivot-table').waitFor();
  assert.equal(await by(page, 'pivot-count').innerText(), '12');
  assert.equal(
    await by(page, 'pivot-total').innerText(),
    total.toLocaleString('en-US'),
  );
  await picture(page, 'extension-matrix');
  const table = by(page, 'pivot-table');
  const column =
    (await table.locator('thead th').allTextContents()).indexOf('差旅') - 1;
  assert.ok(column >= 0);
  const workbook = await download(page, 'pivot-export', '.xlsx');
  if (process.env.OPENCORE_PHASE1_EVIDENCE)
    await writeFile(
      join(process.env.OPENCORE_PHASE1_EVIDENCE, 'studio-extension-pivot.xlsx'),
      workbook,
    );
  const output = readSupplySheet(workbook);
  assert.equal(output.at(-1)?.at(-1), String(total));
  assert.equal(output[2][column + 1], '6360.4');
  await click(page, 'pivot-cell-1-' + column);
  const drill = by(page, 'pivot-drill');
  await by(page, 'drill-detail').first().waitFor();
  assert.equal(await by(page, 'drill-detail').count(), 2);
  assert.match(await drill.innerText(), /BX-2026-1001/);
  assert.match(await drill.innerText(), /BX-2026-1002/);
  await picture(page, 'extension-drill');
  await by(page, 'drill-detail').first().click();
  await by(page, 'details').waitFor();
  await close(page, 'details');
  await close(page, 'pivot-drill');
  await by(page, 'pivot-view').getByText('图表').click();
  await by(page, 'pivot-bars').waitFor();
  await picture(page, 'extension-bars');
  await option(page, 'pivot-date', '发生日期');
  await by(page, 'pivot-date').getByText('发生日期').waitFor();
  await by(page, 'pivot-from').waitFor();
  assert.equal(await by(page, 'pivot-result').count(), 0);
  await input(page, 'pivot-from', '2026-10-01');
  await input(page, 'pivot-to', '2026-10-31');
  await click(page, 'pivot-run');
  assert.equal(await by(page, 'pivot-count').innerText(), '4');
  assert.equal(await by(page, 'pivot-total').innerText(), '7,959.5');
  await option(page, 'pivot-row-period', '按季');
  await click(page, 'pivot-run');
  await by(page, 'pivot-table').getByText('2026-Q4').waitFor();
  await click(page, 'pivot-save');
  await input(page, 'pivot-name', '季度费用分布');
  await click(page, 'pivot-publish');
  await by(page, 'pivot-publish').waitFor({ state: 'hidden' });
  await click(page, 'pivot');
  await option(page, 'pivot-preset', '季度费用分布');
  await by(page, 'pivot-table').getByText('2026-Q3').waitFor();
  assert.equal(await by(page, 'pivot-count').innerText(), '12');
  await confirm(page, 'pivot-remove');
  await by(page, 'pivot-run').waitFor({ state: 'hidden' });
  const saved = (await studio.catalog(token)).modules[0];
  assert.equal(saved.features?.workflow?.stages[1].required, 2);
  assert.deepEqual(saved.pivots, v2.pivots);
  await click(page, 'pivot');
  await page.setViewportSize({ width: 390, height: 844 });
  await by(page, 'pivot-table').waitFor();
  await fits(page);
  await close(page, 'pivot-run');
  await page.setViewportSize({ width: 1440, height: 990 });
}
async function lifecycle(
  page: Page,
  a: ExtensionActors,
  session: BrowserSession,
) {
  await click(page, 'manage-extension');
  await click(page, 'ext-config-expenses');
  await by(page, 'ext-apply').waitFor();
  await selectAssignment(page, 'ext-readers', 'Studio worker', 'multiple');
  await click(page, 'ext-apply');
  await by(page, 'ext-apply').waitFor({ state: 'hidden' });
  assert.equal((await studio.navigation(a.worker.token)).length, 1);
  await confirm(page, 'ext-disable-expenses');
  await by(page, 'ext-uninstall-expenses').waitFor();
  assert.equal((await studio.navigation(a.maker.token)).length, 0);
  await confirm(page, 'ext-uninstall-expenses');
  await confirm(page, 'ext-install-expenses');
  await confirm(page, 'ext-enable-expenses');
  await by(page, 'ext-open-expenses').waitFor();
  const m = (await studio.catalog(a.owner.token)).modules[0];
  assert.equal((await studio.list(a.maker.token, m.id)).total, 12);
  const staff = (await session(a.observer)).page;
  await click(staff, 'pivot');
  await by(staff, 'pivot-empty').waitFor();
  assert.equal(await by(staff, 'pivot-export').count(), 0);
  assert.equal(await by(staff, 'pivot-save').count(), 0);
  const other = (await session(a.other)).page;
  await click(other, 'extensions');
  await by(other, 'ext-starter').waitFor();
  assert.equal(await by(other, 'ext-item-expenses').count(), 0);
  await page.evaluate(() => localStorage.setItem('umi_locale', 'en-US'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await by(page, 'ext-open-expenses').getByText('Open module').waitFor();
  await fits(page);
  await picture(page, 'extension-english');
  await click(page, 'ext-config-expenses');
  await by(page, 'ext-apply').waitFor();
  await fits(page);
  await close(page, 'ext-apply');
}

async function main() {
  await withExtensionActors(async (a, password) => {
    await withStudioBrowser(password, async (session) => {
      const { page: owner, token } = await session(a.owner);
      console.log('==> browser.extension.install');
      await install(owner);
      console.log('==> browser.extension.submit-vote-upgrade-transfer');
      await verifyReview(session, a, owner);
      console.log('==> browser.extension.workflow-editor');
      const m = await settings(owner, token);
      const total = await populate(a, m);
      console.log('==> browser.extension.pivot-drill-export');
      await reporting(owner, token, total);
      console.log('==> browser.extension.reinstall-isolation-mobile');
      await lifecycle(owner, a, session);
      console.log(
        'PASS workflow, pivot reports, drill-down, export, lifecycle, mobile and English UI',
      );
      console.log(
        'PASS installation, conditional input, approval preview, parallel review, upgrade and reassign in Chromium',
      );
    });
  });
}
void main().catch((e) => {
  console.error(e instanceof HttpStatusError ? e.message.split(': ')[0] : e);
  process.exitCode = 1;
});
