import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { createTypedSmokeRuntime } from './runtime';

export async function verifyTools(page: Page, token: string) {
  const { clients } = createTypedSmokeRuntime();
  const drift = await clients.tooling.getOpenApiDriftStatus(token);
  await page.goto('/tools/openapi');
  if (drift.swaggerPath) {
    const link = page.locator('a[href$="' + drift.swaggerPath + '"]');
    await link.waitFor();
    const url = new URL((await link.getAttribute('href'))!, page.url());
    assert.equal(url.pathname, drift.swaggerPath);
    const docs = await page.request.get(url.href);
    assert.equal(docs.status(), 200);
    assert.match(await docs.text(), /swagger-ui/i);
  }
  await page.route(
    '**/tools/openapi/drift',
    (route) => route.fulfill({ json: { ...drift, swaggerPath: null } }),
    { times: 1 },
  );
  await page.reload();
  await page.getByText('不可用', { exact: true }).first().waitFor();
  assert.equal(await page.locator('a[href$="/docs"]').count(), 0);

  await page.goto('/tools/export');
  const downloadButton = page.getByRole('button', { name: /下载方案/ });
  await downloadButton.waitFor();
  await page.locator('#resource').fill('phase-one');
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith('/tools/export/preview') &&
        r.request().method() === 'POST' &&
        r.request().postDataJSON().resource === 'phase-one',
    ),
    page.getByRole('button', { name: '创建导出预览' }).click(),
  ]);
  assert.ok(response.ok());
  const plan = await response.json();
  await page.getByText(plan.filename, { exact: true }).waitFor();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    downloadButton.click(),
  ]);
  const csv = await readFile(await download.path(), 'utf8');
  const lines = csv.trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  for (const field of [
    'resource',
    'filename',
    'format',
    'scope',
    'columns',
    'rowCount',
    'generatedAt',
  ]) {
    assert.ok(
      lines[0].includes(field) && lines[1].includes(String(plan[field])),
      field,
    );
  }
  const uncaught: Error[] = [];
  const record = (error: Error) => {
    uncaught.push(error);
  };
  page.on('pageerror', record);
  await page.goto('/system/area');
  await page.getByRole('tab', { name: '数据导入' }).click();
  assert.equal(await page.locator('textarea#datasetJson').inputValue(), '');
  await page.getByRole('button', { name: '校验地区导入' }).click();
  await page.locator('.ant-form-item-explain-error').first().waitFor();
  await page.goto('/redirect/%2F%2Foutside.invalid');
  page.off('pageerror', record);
  assert.deepEqual(uncaught, []);
  await page.waitForURL((url) => url.pathname === '/404', {
    waitUntil: 'domcontentloaded',
  });
  await page.getByRole('button', { name: /返回首页/ }).click();
  await page.waitForURL((url) => url.pathname === '/dashboard', {
    waitUntil: 'domcontentloaded',
  });
  await page.getByText('账号锁定事件', { exact: true }).first().waitFor();
  console.log(
    'OpenAPI enabled/disabled visibility, CSV plan, empty area import and safe redirect verified.',
  );
}
