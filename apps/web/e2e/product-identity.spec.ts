import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { repoRoot } from './env';
import { env, registerAndSignIn } from './support';

const { Client } = createRequire(resolve(repoRoot, 'packages/database/package.json'))('pg') as {
  Client: new (config: { connectionString: string }) => {
    connect(): Promise<void>;
    end(): Promise<void>;
    query<T>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
  };
};

const password = 'browser-identity-pass';

test('a stale product response cannot replace the selected product', async ({ page, context }) => {
  test.setTimeout(180_000);
  const stamp = Date.now().toString();
  const organization = `Identity Org ${stamp}`;
  await registerAndSignIn(page, `identity-${stamp}@example.com`, 'Identity Owner', organization, password);
  await page.getByRole('button', { name: 'Products & Services' }).click();
  const atlasId = await createCatalogProduct(page, 'Atlas Kit', 'Atlas field notes');
  const beaconId = await createCatalogProduct(page, 'Beacon Kit', 'Beacon field notes');

  for (let iteration = 1; iteration <= 10; iteration += 1) {
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route(/\/backend\/api\/v1\/products\/[0-9a-f-]{36}$/i, async (route) => {
      if (route.request().method() === 'GET' && route.request().url().includes(atlasId)) await gate;
      await route.continue();
    });
    await page.getByRole('button', { name: /^Atlas Kit/ }).click();
    await page.getByRole('button', { name: /^Beacon Kit/ }).click();
    await expect(page.locator('#product-name')).toHaveValue('Beacon Kit');
    const stale = page.waitForResponse((response) => response.request().method() === 'GET' && response.url().includes(atlasId));
    release();
    await stale;
    await expect(page.locator('#product-name')).toHaveValue('Beacon Kit');
    await expect(page.getByRole('button', { name: 'Open product editor' })).toBeEnabled();
    await page.unroute(/\/backend\/api\/v1\/products\/[0-9a-f-]{36}$/i);
    expect(iteration).toBeGreaterThan(0);
  }

  await page.getByRole('button', { name: /^Atlas Kit/ }).click();
  await expect(page.locator('#product-name')).toHaveValue('Atlas Kit');
  await page.getByRole('button', { name: 'Open product editor' }).click();
  await expect(page.getByRole('heading', { name: 'Edit Product' })).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue('Atlas Kit');
  await page.reload();
  await expect(page.getByLabel('Name')).toHaveValue('Atlas Kit');

  const second = await context.newPage();
  await second.goto('/');
  await expect(second.getByText('Identity Owner', { exact: true })).toBeVisible();
  await second.getByRole('button', { name: 'Products & Services' }).click();
  await second.getByRole('button', { name: /^Beacon Kit/ }).click();
  await expect(second.locator('#product-name')).toHaveValue('Beacon Kit');
  await second.getByRole('button', { name: 'Open product editor' }).click();
  await expect(second.getByRole('heading', { name: 'Edit Product' })).toBeVisible();
  await expect(second.getByRole('textbox', { name: 'Name *' })).toHaveValue('Beacon Kit');
  await expect(page.getByRole('textbox', { name: 'Name *' })).toHaveValue('Atlas Kit');
  await second.close();

  await page.getByRole('button', { name: 'Products & Services' }).click();
  await page.getByRole('button', { name: /^Atlas Kit/ }).click();
  await expect(page.locator('#product-name')).toHaveValue('Atlas Kit');
  await page.locator('#product-short').fill('Atlas only notes');
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page.getByText('Product saved.')).toBeVisible();
  await page.getByRole('button', { name: /^Beacon Kit/ }).click();
  await expect(page.locator('#product-name')).toHaveValue('Beacon Kit');
  await expect(page.locator('#product-short')).toHaveValue('Beacon field notes');

  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    const rows = await client.query<{ name: string; short_description: string }>(
      `SELECT p.name, p.short_description
       FROM products p
       JOIN tenants t ON t.id = p.tenant_id
       WHERE t.name = $1 AND p.id = ANY($2::uuid[])
       ORDER BY p.name`,
      [organization, [atlasId, beaconId]],
    );
    expect(rows.rows).toEqual([
      { name: 'Atlas Kit', short_description: 'Atlas only notes' },
      { name: 'Beacon Kit', short_description: 'Beacon field notes' },
    ]);
  } finally {
    await client.end();
  }
});

async function createCatalogProduct(page: Page, name: string, description: string): Promise<string> {
  const created = page.waitForResponse((response) => response.url().includes('/backend/api/v1/products') && response.request().method() === 'POST');
  await page.getByLabel('New product name').fill(name);
  await page.locator('#new-product-short').fill(description);
  await page.getByRole('button', { name: 'Create product' }).click();
  const response = await created;
  expect(response.ok()).toBeTruthy();
  const body = await response.json() as { data: { id: string } };
  await expect(page.locator('#product-name')).toHaveValue(name);
  await expect(page.locator('#product-short')).toHaveValue(description);
  return body.data.id;
}
