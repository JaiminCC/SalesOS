import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { repoRoot } from './env';
import { expectNoDatabaseId, registerAndSignIn } from './support';

const password = 'browser-campaign-surface-pass';

test('campaign templates reject unknown variables and analytics stays internal', async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync(resolve(repoRoot, 'docs/verification/product-phase-2-1'), { recursive: true });
  const stamp = Date.now().toString();
  const organization = `Template Org ${stamp}`;
  await registerAndSignIn(page, `template-${stamp}@example.com`, `Template Owner ${stamp}`, organization, password);
  await page.getByRole('button', { name: 'Campaigns', exact: true }).click();
  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await page.getByRole('button', { name: 'Add template' }).click();
  await page.getByLabel('Template name').fill(`Intro ${stamp}`);
  await page.getByLabel('Subject').fill('Hello {{company_name}}');
  await page.getByLabel('Body').fill('Hello {{contact_first_name}}');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Template saved. It cannot send.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await expect(page.getByText(`Intro ${stamp}`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await expect(page.getByText('Internal email template. Not a Meta-approved WhatsApp template.')).toBeVisible();
  await expect(page.getByText('Subject Hello {{company_name}}')).toBeVisible();
  await expect(page.getByText('Version 1')).toBeVisible();
  expectNoDatabaseId(page);
  await page.screenshot({ path: resolve(repoRoot, 'docs/verification/product-phase-2-1/campaign-template.png') });

  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await page.getByRole('button', { name: 'Add template' }).click();
  await page.getByLabel('Template name').fill(`Broken ${stamp}`);
  await page.getByLabel('Subject').fill('Hello {{secret_field}}');
  await page.getByLabel('Body').fill('Body');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('The template is not valid')).toBeVisible();

  await page.getByRole('button', { name: 'Segments', exact: true }).click();
  await page.getByRole('button', { name: 'Add segment' }).click();
  await page.getByLabel('Segment name').fill(`Operators ${stamp}`);
  await page.getByLabel('Filter field').selectOption('country');
  await page.getByLabel('Filter value').fill('US');
  await page.getByRole('button', { name: 'Preview audience' }).click();
  await expect(page.getByText(/Matching \d+\. Eligible for preparation \d+/)).toBeVisible();
  await page.getByRole('button', { name: 'Save segment' }).click();
  await expect(page.getByText('Segment saved.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Segments', exact: true }).click();
  await expect(page.getByText(`Operators ${stamp}`)).toBeVisible();

  await page.getByLabel('Filters').getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(page.getByText(/Campaigns \d+/)).toBeVisible();
  await expect(page.getByText(/Sent NOT AVAILABLE/)).toBeVisible();
  await expect(page.getByText(/Delivered NOT AVAILABLE/)).toBeVisible();
  await expect(page.getByText(/Conversions NOT AVAILABLE/)).toBeVisible();
  await page.screenshot({ path: resolve(repoRoot, 'docs/verification/product-phase-2-1/campaign-analytics.png') });
});
