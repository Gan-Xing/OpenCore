import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import type { StudioModule } from '@opencore/sdk';
import type { Page } from 'playwright-core';
import {
  withDeliveryActors,
  type DeliveryActors,
  release,
  proposal,
  state,
} from './delivery-fixture';
import { expense, draft, decide } from './extension-fixture';
import { studio, expectStatus } from './studio-fixture';
import {
  by,
  click,
  input,
  option,
  confirm,
  picture,
  selectAssignment,
  download,
  withStudioBrowser,
} from './studio-browser';
import { readSupplySheet } from './supply-workbook';
import { HttpStatusError } from './runtime';

async function capture(name: string, bytes: Buffer) {
  const dir = process.env.OPENCORE_PHASE1_EVIDENCE;
  if (dir) await writeFile(join(dir, 'studio-delivery-' + name), bytes);
}
async function close(page: Page, key: string) {
  await page.keyboard.press('Escape');
  await by(page, key).waitFor({ state: 'hidden' });
}
async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const overflows = await page.evaluate(() =>
    [
      document.documentElement,
      ...document.querySelectorAll(
        '.ant-drawer-body,.ant-drawer-footer,.ant-modal-body,.ant-modal-footer',
      ),
    ]
      .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
      .map((el) => [el.tagName, el.className, el.clientWidth, el.scrollWidth]),
  );
  assert.deepEqual(overflows, []);
}
async function mobile(page: Page, name: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await picture(page, name);
  await fits(page);
  await page.setViewportSize({ width: 1440, height: 990 });
}
async function selectSuite(page: Page, reverse = false) {
  await click(page, 'templates');
  await click(page, 'suite');
  assert.ok(await by(page, 'suite-save').isDisabled());
  await selectAssignment(page, 'suite-writers', 'Studio maker', 'multiple');
  const roles = ['Studio reviewer', 'Studio finance'];
  for (const role of reverse ? roles.reverse() : roles)
    await selectAssignment(page, 'suite-readers', role, 'multiple');
  for (const [i, person] of ['reviewer', 'reviewer', 'finance'].entries()) {
    await selectAssignment(page, 'suite-person-' + i, person, 'single');
  }
}
async function procurement(page: Page, second: Page, a: DeliveryActors) {
  await Promise.all([selectSuite(page), selectSuite(second, true)]);
  await picture(page, 'delivery-suite');
  await mobile(page, 'delivery-suite-mobile');
  const before = await state(a.tenantId);
  const installed = await Promise.all(
    [page, second].map(async (tab) => {
      const [reply] = await Promise.all([
        tab.waitForResponse(
          (r) =>
            r.request().method() === 'POST' &&
            new URL(r.url()).pathname.endsWith('/templates/procurement'),
        ),
        click(tab, 'suite-save'),
      ]);
      assert.ok(reply.ok());
      const body = await reply.json();
      await by(tab, 'suite-form').waitFor({ state: 'hidden' });
      await by(tab, 'module-purchase_request').waitFor();
      return (body.data ?? body).installed;
    }),
  );
  assert.deepEqual(installed.sort(), [false, true]);
  const after = await state(a.tenantId);
  assert.equal(after[0].length, before[0].length + 2);
  assert.equal(after[1], before[1] + 2);
  const list = await studio.catalog(a.owner.token);
  assert.equal(
    list.modules.find((m) => m.code === 'purchase_request')?.definition
      .dependencies[0],
    'supplier',
  );
  assert.equal((await state(a.tenantId))[2].length, 0);
  console.log(
    'PASS Chromium installed one suite across simultaneous browser sessions with reordered roles',
  );
}
async function compare(page: Page, a: DeliveryActors, m: StudioModule) {
  const before = await state(a.tenantId);
  await page.goto('/tools/studio?code=expenses');
  await click(page, 'flow');
  await by(page, 'flow-source').getByText('使用原流程').click();
  await click(page, 'trial');
  await selectAssignment(page, 'trial-applicant', 'maker', 'single');
  await click(page, 'trial-examples');
  await click(page, 'trial-run');
  await by(page, 'trial-outcome-2').waitFor();
  const outcomes = await Promise.all(
    [0, 1, 2].map((i) => by(page, 'trial-outcome-' + i).innerText()),
  );
  assert.deepEqual(outcomes, ['无变化', '增加复核', '增加复核']);
  await picture(page, 'delivery-trials');
  await mobile(page, 'delivery-trials-mobile');
  await click(page, 'trial-edit-0');
  await input(page, 'value-amount', '5001');
  await input(page, 'trial-label', '核对 5,001 元');
  await click(page, 'trial-save-case');
  await by(page, 'trial-save-case').waitFor({ state: 'hidden' });
  assert.equal(await by(page, 'trial-outcome-0').count(), 0);
  await click(page, 'trial-run');
  await by(page, 'trial-outcome-0').getByText('增加复核').waitFor();
  await close(page, 'trial-panel');
  await close(page, 'flow-source');
  assert.deepEqual(await state(a.tenantId), before);
  assert.equal((await studio.versions(a.owner.token, m.id)).length, 2);
  console.log(
    'PASS Chromium compared three paths, edited and reran a sample without publishing or creating a task',
  );
}
async function add(
  a: DeliveryActors,
  m: StudioModule,
  n: string,
  amount: number,
) {
  const draftRow = await draft(a.maker, m, expense(n, amount));
  const submitted = await decide(a.maker, draftRow, 'submit');
  return decide(a.reviewer, submitted);
}
async function archive(page: Page, a: DeliveryActors, m: StudioModule) {
  await add(a, m, 'JAN-CLOSE', 10.25);
  await page.reload();
  await option(page, 'filter-status', '已通过');
  await click(page, 'filter-apply');
  await by(page, 'records')
    .getByText('JAN-CLOSE', { exact: true })
    .first()
    .waitFor();
  await click(page, 'pivot');
  await by(page, 'pivot-table').waitFor();
  await by(page, 'pivot-total').getByText('10.25').waitFor();
  await click(page, 'archives');
  await click(page, 'archive-add');
  await input(page, 'archive-name', '一月差旅费用');
  await input(page, 'archive-month', '2026-01');
  await click(page, 'archive-run');
  await by(page, 'archive-preview').getByText('10.25').waitFor();
  await confirm(page, 'archive-confirm');
  await by(page, 'archive-frozen').getByText('10.25').waitFor();
  await add(a, m, 'LATE', 21.75);
  await click(page, 'archive-recalculate');
  await by(page, 'archive-live').getByText('32', { exact: true }).waitFor();
  assert.ok((await by(page, 'archive-frozen').innerText()).includes('10.25'));
  const book = await download(page, 'archive-export', '.xlsx');
  assert.equal(readSupplySheet(book).at(-1)?.at(-1), '10.25');
  const notes = strFromU8(unzipSync(book)['xl/worksheets/sheet2.xml']);
  assert.ok(notes.includes('approved') && notes.includes('2026-01-31'));
  await capture('month.xlsx', book);
  await picture(page, 'delivery-archive');
  await mobile(page, 'delivery-archive-mobile');
  await click(page, 'archive-back');
  await click(page, 'archive-open-0');
  await by(page, 'archive-frozen').getByText('10.25').waitFor();
  assert.equal(await by(page, 'archive-live').count(), 0);
  await close(page, 'archive-detail');
  await close(page, 'archives');
  console.log(
    'PASS Chromium closed a month, compared late entries and verified the downloaded workbook',
  );
}
async function impact(page: Page, a: DeliveryActors, m: StudioModule) {
  await decide(
    a.maker,
    await draft(a.maker, m, expense('MUST-NOT-EXPORT', 50)),
    'submit',
  );
  // A failed inventory fetch must not hide the independent upgrade report.
  const inventory = '**/tools/studio/extensions';
  await page.route(inventory, (route) => route.abort('failed'));
  await click(page, 'manage-extension');
  await by(page, 'ext-unavailable').waitFor();
  await page.unroute(inventory);
  await click(page, 'impact');
  await by(page, 'impact-summary').getByText('可升级').waitFor();
  await close(page, 'impact-summary');
  await by(page, 'ext-unavailable').locator('.ant-alert button').click();
  await by(page, 'partners').waitFor();
  await click(page, 'impact');
  await by(page, 'impact-summary').getByText('可升级').waitFor();
  await input(page, 'impact-engine', '2.0.0');
  await click(page, 'impact-run');
  await by(page, 'impact-summary').getByText('需处理 1').waitFor();
  const report = await download(page, 'impact-download', '.json');
  const data = JSON.parse(report.toString());
  assert.equal(data.pending, 1);
  assert.equal(data.steps[0].code, 'expenses');
  assert.ok(data.steps[0].actions[0]);
  for (const content of [a.maker.id, a.reviewer.id, 'MUST-NOT-EXPORT'])
    assert.ok(!report.toString().includes(content));
  await capture('impact.json', report);
  await picture(page, 'delivery-impact');
  await mobile(page, 'delivery-impact-mobile');
  await close(page, 'impact-summary');
  console.log(
    'PASS Chromium previewed an incompatible upgrade and downloaded a sanitized impact report',
  );
}
async function partners(page: Page, a: DeliveryActors, m: StudioModule) {
  await click(page, 'partners');
  await click(page, 'grant-add');
  await selectAssignment(page, 'grant-user', 'worker', 'single');
  await input(page, 'grant-name', 'A · 财务核对');
  await click(page, 'grant-events');
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '审批通过' })
    .click();
  await by(page, 'grant-events').getByRole('combobox').press('Escape');
  await input(page, 'grant-expiry', '2099-12-31T17:00');
  await click(page, 'grant-save');
  await by(page, 'grant-item-0').getByText('A · 财务核对').waitFor();
  const first = await studio.pullSubscription(a.worker.token, m.id, {
    limit: 1,
  });
  assert.equal(first.items.length, 1);
  await studio.confirmSubscription(a.worker.token, m.id, {
    revision: first.revision,
    cursor: first.cursor,
  });
  await confirm(page, 'grant-pause-0');
  await by(page, 'grant-item-0').getByText('已暂停').waitFor();
  await expectStatus(
    studio.pullSubscription(a.worker.token, m.id, { limit: 5 }),
    403,
  );
  assert.equal(
    (await studio.pullSubscription(a.second.token, m.id, { limit: 5 })).items
      .length,
    2,
  );
  await picture(page, 'delivery-partners');
  await mobile(page, 'delivery-partners-mobile');
  await click(page, 'grant-renew-0');
  await click(page, 'grant-save');
  await by(page, 'grant-item-0').getByText('授权中').waitFor();
  const next = await studio.pullSubscription(a.worker.token, m.id, {
    limit: 5,
  });
  assert.equal(next.items.length, 1);
  assert.notEqual(next.cursor, first.cursor);
  await page.evaluate(() => localStorage.setItem('umi_locale', 'en-US'));
  await page.reload();
  await by(page, 'partners').getByText('Partner access').waitFor();
  await click(page, 'partners');
  await by(page, 'grant-item-1').waitFor();
  await mobile(page, 'delivery-english');
  console.log(
    'PASS Chromium created, paused and renewed one partner without interrupting the other, including English and narrow layouts',
  );
}

void withDeliveryActors(async (a, password) => {
  const installed = await studio.installExtension(a.owner.token, release(a));
  const m = await studio.setFeatures(a.owner.token, installed.id, {
    revision: installed.revision,
    features: {
      pivots: [],
      workflow: { stages: proposal(a).workflow.stages.slice(0, 1) },
    },
  });
  await studio.grantSubscription(a.owner.token, m.id, {
    revision: 0,
    userId: a.second.id,
    events: ['approved'],
    name: 'B · 费用归档',
    expiresAt: '2099-12-31T00:00:00.000Z',
  });
  await withStudioBrowser(password, async (session) => {
    const { page, token } = await session(a.owner);
    a.owner.token = token;
    console.log('==> browser.delivery.procurement');
    const retry = await session(a.owner);
    await procurement(page, retry.page, a);
    console.log('==> browser.delivery.compare');
    await compare(page, a, m);
    console.log('==> browser.delivery.archive');
    await archive(page, a, m);
    console.log('==> browser.delivery.impact');
    await impact(page, a, m);
    console.log('==> browser.delivery.partners');
    await partners(page, a, m);
    const staff = (await session(a.worker)).page;
    await by(staff, 'records').waitFor();
    assert.equal(await by(staff, 'templates').count(), 0);
    assert.equal(await by(staff, 'extensions').count(), 0);
    assert.equal(await by(staff, 'flow').count(), 0);
    await click(staff, 'pivot');
    await by(staff, 'pivot-table').waitFor();
    assert.equal(await by(staff, 'archives').count(), 0);
  });
}).catch((error) => {
  console.error(
    error instanceof HttpStatusError ? error.message.split(': ')[0] : error,
  );
  process.exitCode = 1;
});
