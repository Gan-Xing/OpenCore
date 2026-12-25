import { strict as assert } from 'node:assert';
import type { Page } from 'playwright-core';

export async function login(
  page: Page,
  username: string,
  password: string,
  landingPath = '/dashboard',
): Promise<string> {
  await page.goto('/user/login', { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('用户名', { exact: true }).fill(username);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: /^登\s*录$/ }).click();
  await page.waitForURL((url) => url.pathname === landingPath, {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('main').first().waitFor();
  const token = await page.evaluate(
    () =>
      sessionStorage.getItem('opencore.admin.token') ??
      localStorage.getItem('opencore.admin.token'),
  );
  assert.ok(token, 'Login did not establish an active session');
  return token;
}
