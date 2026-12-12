import { randomBytes } from 'node:crypto';
import type { Browser, Page } from 'playwright-core';
import { capture } from './phase1-evidence';
import { getSmokePrisma } from './prisma';
import { withRecoveryFixture } from './recovery-fixture';
import { assertEqual, assertString, createTypedSmokeRuntime } from './runtime';

export async function verifyRecovery(browser: Browser, baseURL: string) {
  const { apiRequest, clients } = createTypedSmokeRuntime();
  await withRecoveryFixture(
    async ({ email, username, userId, newPassword, oldToken, readCode }) => {
      const db = getSmokePrisma();
      const context = await browser.newContext({
        baseURL,
        locale: 'zh-CN',
        viewport: { width: 390, height: 844 },
      });
      const code = `company-${username.replace('_', '-')}`;
      try {
        await db.tenant.create({
          data: {
            code,
            slug: code,
            name: '第二家公司 · 国际服务中心',
            memberships: { create: { userId, status: 'active' } },
          },
        });
        const page = await context.newPage();
        await page.goto('/user/login', { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: '忘记密码？' }).click();
        const dialog = page.getByRole('dialog');
        await dialog.locator('input[type=email]').fill(email);
        await dialog.getByRole('button', { name: '发送重置码' }).click();
        const resetCode = await readCode();
        await dialog.locator('#password-recovery_code').waitFor();
        await capture(page, '05-recovery');
        await dialog.locator('#password-recovery_code').fill(resetCode);
        await dialog
          .locator('#password-recovery_newPassword')
          .fill(newPassword);
        await dialog
          .locator('#password-recovery_confirmPassword')
          .fill(newPassword);
        await dialog.getByRole('button', { name: '重置密码' }).click();
        await dialog.waitFor({ state: 'hidden' });
        await apiRequest('/auth/me', { token: oldToken, expected: [401] });
        await page.getByPlaceholder('用户名', { exact: true }).fill(username);
        await page.locator('input[type=password]').fill(newPassword);
        await page.getByRole('checkbox', { name: '记住登录状态' }).uncheck();
        await page.getByRole('button', { name: /^登\s*录$/ }).click();
        const company = dialog.getByRole('button', { name: /第二家公司/ });
        await company.waitFor();
        assertEqual(
          await company.evaluate(
            (button) =>
              button.scrollWidth <= button.clientWidth &&
              button.getBoundingClientRect().right <= window.innerWidth,
          ),
          true,
          'long company names fit on mobile',
        );
        await capture(page, '06-company-picker');
        await dialog.getByRole('button', { name: /\(root\)/ }).click();
        await page.waitForURL('**/dashboard');
        await page.reload({ waitUntil: 'domcontentloaded' });
        const token = assertString(
          await page.evaluate(() =>
            sessionStorage.getItem('opencore.admin.token'),
          ),
          'authenticated browser session',
        );
        assertEqual(
          await page.evaluate(() =>
            localStorage.getItem('opencore.admin.token'),
          ),
          null,
          'no persistent token without remember me',
        );
        const current = await clients.rbac.me(token);
        assertEqual(current.user.id, userId, 'recovered user');
        assertEqual(
          current.user.activeTenant?.code,
          'root',
          'company selected by name',
        );
        await verifyPersonalCenter(page, token, username, newPassword);
      } finally {
        await context.close();
        await db.tenant.deleteMany({ where: { code } });
      }
    },
  );
}

async function verifyPersonalCenter(
  page: Page,
  token: string,
  username: string,
  password: string,
) {
  const {
    apiRequest,
    clients: { rbac },
  } = createTypedSmokeRuntime();
  const secondDevice = await rbac.login({
    username,
    password,
    tenantCode: 'root',
  });
  if (secondDevice.status !== 'authenticated')
    throw new Error('Missing second session');
  await page.goto('/personal/profile', { waitUntil: 'domcontentloaded' });
  const field = page.locator('#displayName');
  await field.fill('Profile updated');
  const [saved] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/core/users/profile') &&
        response.request().method() === 'PATCH',
    ),
    page.getByRole('button', { name: /保\s*存/ }).click(),
  ]);
  assertEqual(saved.ok(), true, 'profile updated');
  assertEqual(
    (await rbac.getUserProfile(token)).displayName,
    'Profile updated',
    'persisted name',
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await field.waitFor();
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLInputElement>('#displayName')?.value ===
      'Profile updated',
  );
  await page.getByRole('tab', { name: '安全设置' }).click();
  const [kicked] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response
          .url()
          .endsWith('/core/users/profile/sessions/kick-out-others') &&
        response.request().method() === 'POST',
    ),
    page.getByRole('button', { name: /退出其他设备/ }).click(),
  ]);
  assertEqual(kicked.ok(), true, 'sign out other devices');
  await apiRequest('/auth/me', {
    token: secondDevice.accessToken,
    expected: [401],
  });
  await rbac.me(token);
  const replacement = randomBytes(18).toString('base64url');
  await page.locator('#oldPassword').fill(password);
  await page.locator('#newPassword').fill(replacement);
  await page.locator('#confirmPassword').fill(replacement);
  await page.getByRole('button', { name: /修改密码/ }).click();
  await page.waitForURL((url) => url.pathname === '/user/login');
  assertEqual(
    await page.evaluate(() => sessionStorage.getItem('opencore.admin.token')),
    null,
    'token cleared after password change',
  );
  await apiRequest('/auth/me', { token, expected: [401] });
  const nextSession = await rbac.login({
    username,
    password: replacement,
    tenantCode: 'root',
  });
  assertEqual(nextSession.status, 'authenticated', 'profile password accepted');
  if (nextSession.status === 'authenticated') {
    assertEqual(
      (await rbac.getUserProfile(nextSession.accessToken)).displayName,
      'Profile updated',
      'profile visible after re-login',
    );
    await rbac.logout(nextSession.accessToken);
  }
}
