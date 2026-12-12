#!/usr/bin/env node
import { chromium } from 'playwright-core';
import { verifyBrand } from './phase1-brand';
import { capture } from './phase1-evidence';
import { login } from './phase1-login';
import { verifyRecovery } from './phase1-recovery';
import { verifyWork } from './phase1-reports';
import { verifyRoutes } from './phase1-routes';
import { verifyTenants } from './phase1-tenants';
import { verifyTools } from './phase1-tools';
import { disconnectSmokePrisma } from './prisma';
import { assertString, createTypedSmokeRuntime } from './runtime';

async function main() {
  const { username } = createTypedSmokeRuntime();
  const password = assertString(
    process.env.OPENCORE_SMOKE_ADMIN_PASSWORD ||
      process.env.BOOTSTRAP_ADMIN_PASSWORD,
    'test admin password',
  );
  const baseURL =
    process.env.OPENCORE_SMOKE_ADMIN_BASE_URL || 'http://127.0.0.1:39174';
  const browser = await chromium.launch({
    executablePath:
      process.env.OPENCORE_SMOKE_CHROME_BIN || '/usr/bin/chromium',
  });
  try {
    const root = await browser.newPage({
      baseURL,
      locale: 'zh-CN',
      viewport: { width: 1440, height: 925 },
    });
    root.setDefaultTimeout(15000);
    const token = await login(root, username, password);
    await root.waitForLoadState('networkidle');
    await capture(root, '01-dashboard');
    await verifyTools(root, token);
    await verifyBrand(root);
    console.log(
      'Brand saved, refreshed, verified anonymously, originals restored.',
    );
    await verifyRecovery(browser, baseURL);
    console.log(
      'SMTP recovery, company picker, profile, device sessions and password rotation verified.',
    );
    await verifyWork(browser, baseURL, token);
    await verifyTenants(browser, baseURL, root);
    console.log('Both company onboarding flows verified.');
    await verifyRoutes(root);
  } finally {
    await browser.close();
    await disconnectSmokePrisma();
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
