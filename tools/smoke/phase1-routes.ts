import { strict as assert } from 'node:assert';
import type { Page } from 'playwright-core';
import routes from '../../apps/admin/config/routes';

type Route = {
  path: string;
  component?: string;
  redirect?: string;
  routes?: Route[];
};

function flatten(entries: Route[]): Route[] {
  return entries.flatMap((route) =>
    route.routes ? flatten(route.routes) : [route],
  );
}

const removed = [
  '/integrations/billing-design',
  '/integrations/wechat',
  '/optional/export-jobs',
];

const examples: Record<string, string> = {
  '/*': '/missing-phase-one-page',
  '/user/*': '/user/missing-phase-one-page',
  '/redirect/*': '/redirect/dashboard',
};

async function verifyRoute(page: Page, route: Route) {
  const entry = examples[route.path] ?? route.path;
  const target =
    route.redirect ?? (route.path === '/redirect/*' ? '/dashboard' : entry);
  const errors: string[] = [];
  const onError = (e: Error) => errors.push(e.message);
  page.on('pageerror', onError);
  try {
    await page.goto(entry, { waitUntil: 'domcontentloaded' });
    await page.waitForURL((url) => url.pathname === target, {
      waitUntil: 'domcontentloaded',
    });
    if (target === '/user/login') {
      await page.getByPlaceholder('用户名', { exact: true }).waitFor();
    } else if (target === '/user/social-login') {
      await page.locator('.ant-result, .ant-alert-error').first().waitFor();
    } else if (route.component?.startsWith('./Exception/')) {
      const title = route.component.slice('./Exception/'.length);
      await page
        .locator('.ant-result-title')
        .filter({ hasText: title })
        .first()
        .waitFor();
    } else {
      await page.locator('main').first().waitFor();
      await page.waitForFunction(() => {
        const main = document.querySelector('main');
        return (
          main &&
          main.innerText.trim().length > 0 &&
          !main.querySelector('.ant-spin-spinning, .ant-skeleton-active')
        );
      });
    }
    await page.waitForLoadState('networkidle');
    const visible = await page.locator('body').innerText();
    assert.doesNotMatch(
      visible,
      /Application Error|Cannot read properties|页面异常|ChunkLoadError/,
    );
    if (!route.component?.startsWith('./Exception/')) {
      assert.equal(
        await page
          .locator('.ant-result-403, .ant-result-404, .ant-result-500')
          .count(),
        0,
        target,
      );
    }
    assert.deepEqual(errors, [], 'Uncaught browser errors');
    const actions = await page
      .locator('main button:visible')
      .evaluateAll((nodes) =>
        Array.from(
          new Set(
            nodes
              .map(
                (node) =>
                  node.getAttribute('aria-label') || node.textContent?.trim(),
              )
              .filter(Boolean),
          ),
        ),
      );
    console.log(JSON.stringify({ path: route.path, target, actions }));
  } finally {
    page.off('pageerror', onError);
  }
}

export async function verifyRoutes(page: Page) {
  const current = flatten(routes);
  for (const path of removed) {
    assert.ok(
      !current.some((entry) => entry.path === path),
      'retired route still registered: ' + path,
    );
  }
  await page.goto('/dashboard');
  await page.locator('main').first().waitFor();
  for (const path of removed) {
    assert.equal(await page.locator('a[href="' + path + '"]').count(), 0);
  }
  const checks = current.concat(
    removed.map((path) => ({ path, component: './Exception/404' })),
  );
  const failures: string[] = [];
  for (const route of checks) {
    try {
      await verifyRoute(page, route);
    } catch (error) {
      failures.push(
        route.path +
          ' → ' +
          new URL(page.url()).pathname +
          ' ' +
          String(error).slice(0, 300),
      );
    }
  }
  assert.deepEqual(failures, [], 'Admin route checks');
  console.log('Entrypoints validated:', checks.length);
}
