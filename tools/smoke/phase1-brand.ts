import { strict as assert } from 'node:assert';
import { capture } from './phase1-evidence';
import type { Page } from 'playwright-core';
import type { SystemConfigRuntimeSummary } from '@opencore/sdk';

async function verifyVisibleBrand(page: Page, title: string, logo: string) {
  await page
    .getByText(title, { exact: true })
    .filter({ visible: true })
    .first()
    .waitFor();
  await page.waitForFunction(
    (expected) =>
      Array.from(
        document.querySelectorAll<HTMLImageElement>('img[alt="logo"]'),
      ).some(
        (image) =>
          image.getAttribute('src') === expected &&
          image.complete &&
          image.naturalWidth > 0 &&
          image.getBoundingClientRect().width > 0,
      ),
    logo,
  );
}

export async function verifyBrand(page: Page) {
  const [runtime, list] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/core/config/runtime') &&
        response.request().method() === 'GET',
    ),
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/core/config') &&
        response.request().method() === 'GET',
    ),
    page.goto('/system/config'),
  ]);
  assert.ok(
    runtime.ok() && list.ok(),
    'Root admin must be able to read configuration',
  );
  const original: SystemConfigRuntimeSummary = await runtime.json();
  const authorization = await list.request().headerValue('authorization');
  const browser = page.context().browser();
  assert.ok(
    browser && authorization && original.adminLogo && original.adminTitle,
    'Branding, credentials and browser are required',
  );
  const api = new URL(list.url());
  api.search = '';
  const title = 'OpenCore QA ' + Date.now();
  const dialog = page.getByRole('dialog');
  const save = async (setting: 'title' | 'logo') => {
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === 'PATCH' &&
          res.url() === api.href + '/opencore.admin.' + setting,
      ),
      dialog.locator('.ant-modal-footer .ant-btn-primary').click(),
    ]);
    assert.ok(response.ok(), 'Saving ' + setting + ' failed');
    await dialog.waitFor({ state: 'hidden' });
  };
  const login = await browser.newPage();
  try {
    await page.locator('[data-brand-edit="title"]').click();
    await dialog.locator('input[id="value"]').fill(title);
    await save('title');
    await page.locator('[data-brand-edit="logo"]').click();
    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 160;
      const context = canvas.getContext('2d')!;
      context.fillStyle = 'hsl(' + (Date.now() % 360) + ', 70%, 45%)';
      context.fillRect(0, 0, 160, 160);
      context.clearRect(48, 48, 64, 64);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'brand.png',
      mimeType: 'image/png',
      buffer: Buffer.from(image, 'base64'),
    });
    const preview = dialog.locator('#brand-logo-preview');
    await page.waitForFunction((previous) => {
      const el = document.querySelector<HTMLImageElement>(
        '#brand-logo-preview',
      );
      return (
        el?.complete &&
        el.src !== previous &&
        el.naturalWidth === 128 &&
        el.src.startsWith('data:image/png;base64,')
      );
    }, original.adminLogo);
    const logo = await preview.getAttribute('src');
    assert.ok(logo);
    await save('logo');
    await verifyVisibleBrand(page, title, logo);
    await page.goto('/dashboard');
    await verifyVisibleBrand(page, title, logo);
    await page.reload();
    await verifyVisibleBrand(page, title, logo);
    await login.goto(new URL('/user/login', page.url()).href);
    await verifyVisibleBrand(login, title, logo);
    await capture(login, '07-brand');
    await login.goto(new URL('/user/social-login', page.url()).href);
    await verifyVisibleBrand(login, title, logo);
  } finally {
    await login.close();
    const restored = await Promise.all(
      [
        ['title', original.adminTitle],
        ['logo', original.adminLogo],
      ].map(([key, value]) =>
        page.request.patch(api.href + '/opencore.admin.' + key, {
          headers: { authorization },
          data: { value },
        }),
      ),
    );
    assert.ok(
      restored.every((response) => response.ok()),
      'Could not restore branding',
    );
    await page.goto('/dashboard');
    await verifyVisibleBrand(page, original.adminTitle, original.adminLogo);
  }
}
