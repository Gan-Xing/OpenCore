import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from 'playwright-core';

export async function capture(page: Page, name: string) {
  const dir = process.env.OPENCORE_PHASE1_EVIDENCE;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({
    path: join(dir, name + '.png'),
    animations: 'disabled',
    maskColor: '#334155',
    mask: [page.locator('input[type=password], input[type=email]')],
  });
}
