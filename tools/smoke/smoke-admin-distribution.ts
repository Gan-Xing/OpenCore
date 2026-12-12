#!/usr/bin/env node
// Run only against a disposable extracted release. No hard-coded account or network fallback.
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { login } from './phase1-login';
import { capture } from './phase1-evidence';
import { createTypedSmokeRuntime } from './runtime';

async function main() {
  const configPath = process.env.OPENCORE_DISTRIBUTION_TEST_FILE;
  assert.ok(
    configPath && process.env.OPENCORE_PHASE2_DISPOSABLE === 'true',
    'Use an isolated loopback fixture and its private test configuration.',
  );
  const { loadConfig } = require('../scripts/distribution/config.cjs');
  const release = JSON.parse(await readFile('opencore-release.json', 'utf8'));
  const mode = process.env.OPENCORE_DISTRIBUTION_TEST_MODE;
  assert.ok(mode === 'install' || mode === 'demo');
  const demo = mode === 'demo';
  const config = loadConfig(configPath, mode);
  const baseURL = 'http://127.0.0.1:' + config.OPENCORE_DEPLOY_ADMIN_PORT;
  const api = 'http://127.0.0.1:' + config.OPENCORE_DEPLOY_API_PORT;
  assert.equal(config.OPENCORE_DEPLOY_PUBLIC_API_BASE_URL, api);
  assert.equal(config.OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL, baseURL);
  for (const key of ['DATABASE_URL', 'REDIS_URL', 'S3_ENDPOINT'])
    assert.equal(new URL(config[key]).hostname, '127.0.0.1');
  process.env.OPENCORE_SMOKE_BASE_URL = api;
  process.env.OPENCORE_SMOKE_API_PREFIX = '/api';
  const { clients } = createTypedSmokeRuntime();
  const browser = await chromium.launch({
    executablePath:
      process.env.OPENCORE_SMOKE_CHROME_BIN || '/usr/bin/chromium',
  });
  try {
    const page = await browser.newPage({
      baseURL,
      locale: 'zh-CN',
      viewport: { width: 1440, height: 940 },
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.name));
    page.on('response', (r) => {
      if (r.url().startsWith(api + '/api/') && r.status() >= 400)
        errors.push(String(r.status()) + ' ' + new URL(r.url()).pathname);
    });
    await page.goto('/user/login');
    await page.getByPlaceholder('用户名', { exact: true }).waitFor();
    assert.equal(await page.getByTestId('demo-login').count(), demo ? 1 : 0);
    await capture(page, mode + '-login');
    const token = await login(
      page,
      config.BOOTSTRAP_ADMIN_USERNAME,
      config.BOOTSTRAP_ADMIN_PASSWORD,
    );
    await page.getByText('账号锁定事件', { exact: true }).first().waitFor();
    await page.waitForLoadState('networkidle');
    const version = await clients.monitoring.getVersion(token);
    assert.equal(version.version, release.version);
    assert.equal(version.commit, release.commit.slice(0, 7));
    assert.equal(version.environment, 'production');
    assert.equal(
      (await clients.tooling.getOpenApiDriftStatus(token)).swaggerPath,
      null,
    );
    const tickets = await clients.collaboration.listTickets(token, {});
    const customers = await clients.businessCore.listCustomers(token, {});
    assert.ok(
      demo
        ? tickets.total > 0 && customers.total > 0
        : tickets.total === 0 && customers.total === 0,
    );
    assert.equal(await page.getByTestId('demo-banner').count(), demo ? 1 : 0);
    const toggle = page.getByTestId('demo-guide-toggle');
    assert.equal(await toggle.count(), demo ? 1 : 0);
    if (demo) {
      await toggle.click();
      await page.getByTestId('demo-guide-tickets').waitFor();
      await capture(page, 'demo-guide');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      for (const [id, url] of [
        ['tickets', '/collaboration/tickets'],
        ['reports', '/optional/reports'],
        ['customers', '/business/accounts'],
      ]) {
        await toggle.click();
        await page.getByTestId('demo-guide-' + id).click();
        await page.waitForURL((u) => u.pathname === url);
        await page.waitForLoadState('networkidle');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(
          await page
            .locator('.ant-result-403,.ant-result-404,.ant-result-500')
            .count(),
          0,
        );
        if (id === 'reports')
          await page.locator('[data-report-status=all]').waitFor();
        else await page.locator('tr[data-row-key]').first().waitFor();
        await capture(page, 'demo-' + id);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/dashboard');
      await toggle.click();
      await page.getByTestId('demo-guide-customers').waitFor();
      await page.getByText('账号锁定事件', { exact: true }).first().waitFor();
      await page.waitForLoadState('networkidle');
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await capture(page, 'demo-mobile');
    } else await capture(page, 'customer-dashboard');
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        profile: config.OPENCORE_DISTRIBUTION_PROFILE,
        commit: version.commit,
        version: version.version,
        tickets: tickets.total,
        customers: customers.total,
        swagger: false,
        browserErrors: errors.length,
      }),
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(
    e instanceof Error ? e.message : 'Distribution browser check failed',
  );
  process.exitCode = 1;
});
