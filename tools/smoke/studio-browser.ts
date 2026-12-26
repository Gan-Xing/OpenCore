import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { chromium, type Page } from 'playwright-core';
import { capture } from './phase1-evidence';
import { login } from './phase1-login';
import { smoke, type StudioActor } from './studio-fixture';

export const by = (page: Page, key: string) =>
  page.getByTestId('studio-' + key);
export async function click(page: Page, key: string) {
  await by(page, key).click();
}
export async function input(page: Page, key: string, value: string) {
  const el = by(page, key);
  const tag = await el.evaluate((e) => e.tagName);
  await (['INPUT', 'TEXTAREA'].includes(tag) ? el : el.locator('input')).fill(
    value,
  );
}
export async function option(page: Page, key: string, value: string) {
  const menus = page.locator('.ant-select-dropdown:visible');
  await menus.first().waitFor({ state: 'hidden' });
  await click(page, key);
  // Playwright retries may scroll an already visible portal to the viewport
  // center. Ant then reanchors it to the fixed drawer between down and up.
  await menus
    .locator('.ant-select-item-option:visible')
    .filter({ hasText: value })
    .first()
    .click({ scroll: 'none' });
  await menus.first().waitFor({ state: 'hidden' });
}
export async function selectAssignment(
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

export async function confirm(page: Page, key: string) {
  await click(page, key);
  await page.locator('.ant-popconfirm:visible button.ant-btn-primary').click();
}
export async function picture(page: Page, key: string) {
  if (!process.env.OPENCORE_PHASE1_EVIDENCE) return;
  await page
    .locator('.ant-message-notice')
    .first()
    .waitFor({ state: 'hidden' });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await capture(page, 'studio-' + key);
}
export async function field(
  page: Page,
  kind: string,
  key: string,
  label: string,
  required = true,
  unique = false,
) {
  await click(page, 'add-' + kind);
  await input(page, 'field-key', key);
  await input(page, 'field-label', label);
  if (required) await by(page, 'field-required').check();
  if (unique) await by(page, 'field-unique').check();
}
export async function publish(page: Page) {
  await click(page, 'save-draft');
  await by(page, 'design').waitFor({ state: 'hidden' });
  await confirm(page, 'publish');
  await by(page, 'publish').waitFor({ state: 'hidden' });
  await by(page, 'row-new').waitFor();
}
export async function download(page: Page, key: string, extension: string) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    click(page, key),
  ]);
  assert.ok(file.suggestedFilename().endsWith(extension));
  const path = await file.path();
  assert.ok(path);
  const buffer = await readFile(path);
  assert.ok(buffer.length > 20);
  if (extension === '.xlsx')
    assert.equal(buffer.subarray(0, 2).toString(), 'PK');
  return buffer;
}
export async function action(page: Page, name: string, comment: string) {
  await click(page, name);
  await input(page, 'comment', comment);
  const [res] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/transition') && r.request().method() === 'POST',
    ),
    click(page, 'transition-save'),
  ]);
  assert.equal(res.status(), 200);
  await by(page, 'transition-save').waitFor({ state: 'hidden' });
}

export type BrowserSession = (
  actor: StudioActor,
  landingPath?: string,
) => Promise<{ page: Page; token: string }>;
export async function withStudioBrowser(
  password: string,
  verify: (session: BrowserSession) => Promise<void>,
  startPath: '/tools/studio' | '/business' = '/tools/studio',
) {
  const baseURL =
    process.env.OPENCORE_SMOKE_ADMIN_BASE_URL || 'http://127.0.0.1:39174';
  const admin = new URL(baseURL);
  assert.ok(
    ['127.0.0.1', 'localhost', '[::1]'].includes(admin.hostname) &&
      ['http:', 'https:'].includes(admin.protocol) &&
      admin.pathname === '/' &&
      !admin.username &&
      !admin.password &&
      !admin.search &&
      !admin.hash,
  );
  assert.equal(
    new URL(process.env.OPENCORE_SMOKE_ADMIN_API_BASE_URL || smoke.baseUrl)
      .origin,
    new URL(smoke.baseUrl).origin,
  );
  const browser = await chromium.launch({
    executablePath:
      process.env.OPENCORE_SMOKE_CHROME_BIN || '/usr/bin/chromium',
  });
  const pages: Page[] = [];
  const errors: string[] = [];
  async function session(actor: StudioActor, landingPath?: string) {
    const page = await browser.newPage({
      baseURL,
      locale: 'zh-CN',
      viewport: { width: 1440, height: 990 },
      reducedMotion: 'reduce',
    });
    pages.push(page);
    page.setDefaultTimeout(20000);
    page.on('pageerror', (e) => errors.push(e.name));
    page.on('response', (r) => {
      if (
        new URL(r.url()).pathname.includes(
          startPath === '/business' ? '/business/' : '/tools/studio/',
        ) &&
        r.status() >= 400
      )
        errors.push(startPath + ' HTTP ' + r.status());
    });
    // Keep even a misconfigured Admin bundle from sending test credentials off host.
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return [admin.origin, new URL(smoke.baseUrl).origin].includes(
        url.origin,
      ) || ['data:', 'blob:'].includes(url.protocol)
        ? route.continue()
        : route.abort();
    });
    const token = await login(page, actor.username, password, landingPath);
    if (startPath === '/tools/studio') await page.goto(startPath);
    return { page, token };
  }
  try {
    await verify(session);
    assert.deepEqual(errors, []);
  } catch (error) {
    for (const [i, page] of pages.entries())
      await capture(
        page,
        (startPath === '/business' ? 'failure-supply-' : 'failure-studio-') + i,
      ).catch(() => undefined);
    throw error;
  } finally {
    await browser.close();
  }
}
