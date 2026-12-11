import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { repoRoot } from './env';
import { registerAndSignIn } from './support';

const password = 'browser-responsive-pass';
const viewports = [
  [1920, 1080],
  [1440, 900],
  [1280, 800],
  [1024, 768],
  [768, 1024],
  [390, 844],
] as const;

test('representative screens keep a primary action available at six viewports', async ({ page }) => {
  test.setTimeout(180_000);
  const directory = resolve(repoRoot, 'docs/verification/product-phase-2-1');
  mkdirSync(directory, { recursive: true });
  const stamp = Date.now().toString();
  await registerAndSignIn(page, `layout-${stamp}@example.com`, `Layout Owner ${stamp}`, `Layout Org ${stamp}`, password);
  const measurements: Array<{ width: number; height: number; route: string; overflow: number; actionVisible: boolean }> = [];
  const routes = [
    ['/workspace/leads', 'Lead Discovery'],
    ['/workspace/campaigns', 'Campaigns'],
    ['/workspace/analytics', 'Analytics'],
    ['/workspace/inbox', 'AI Conversations'],
    ['/workspace/meetings', 'Meetings & Notes'],
    ['/workspace/security', 'Security Center'],
  ] as const;
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const [route, action] of routes) {
      await page.goto(route);
      if (width <= 768) await page.getByRole('button', { name: 'Open navigation' }).click();
      await expect(page.getByRole('navigation').getByRole('button', { name: action, exact: true })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      measurements.push({ width, height, route, overflow, actionVisible: true });
      if (width === 390 && route === '/workspace/leads') {
        await page.screenshot({ path: resolve(directory, 'layout-mobile-crm.png') });
      }
      if (width === 768 && route === '/workspace/analytics') {
        await page.screenshot({ path: resolve(directory, 'layout-tablet-analytics.png') });
      }
    }
  }
  writeFileSync(resolve(directory, 'viewport-measurements.json'), JSON.stringify(measurements, null, 2));
  const material = measurements.filter((item) => item.overflow > 24);
  expect(material, JSON.stringify(material)).toEqual([]);
});
