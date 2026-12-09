import { createHmac } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { e2eProcessEnv, loadRootEnv } from './env';

const env = e2eProcessEnv(loadRootEnv());
const password = 'browser-analytics-pass';

test('signed-in analytics uses stored records and does not invent revenue', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now().toString();
  const organization = `Analytics Org ${stamp}`;
  const owner = `Analytics Owner ${stamp}`;
  await registerAndSignIn(page, `analytics-${stamp}@example.com`, owner, organization);
  await page.getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace\/analytics$/);
  expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  await expect(page.getByText('crm.active_leads')).toBeVisible();
  await expect(page.getByText('Recognized revenue is unavailable.').or(page.getByText('No financial recognition source exists.'))).toBeVisible();
  await page.getByRole('group', { name: 'Analytics sections' }).getByRole('button', { name: 'Report builder', exact: true }).click();
  await page.getByLabel('Report name').fill(`Weekly ${stamp}`);
  await page.getByRole('button', { name: 'Save report' }).click();
  await expect(page.getByText(`Weekly ${stamp}`)).toBeVisible();
  await expect(page.getByText(/Page 1 of/)).toBeVisible();
  await page.getByRole('button', { name: 'Clone', exact: true }).click();
  await expect(page.getByText(`Copy of Weekly ${stamp}`)).toBeVisible();
  await page.getByRole('button', { name: 'Schedule daily' }).first().click();
  await expect(page.getByText('Daily schedule saved. It will not send email.')).toBeVisible();
  const sections = page.getByRole('group', { name: 'Analytics sections' });
  await sections.getByRole('button', { name: 'Schedules', exact: true }).click();
  await expect(page.getByText('DAILY')).toBeVisible();
  await page.getByRole('button', { name: 'Run now' }).click();
  await expect(page.getByText('Scheduled report generated inside SalesOS.')).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('PAUSED', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByText('ACTIVE', { exact: true })).toBeVisible();
  await sections.getByRole('button', { name: 'Saved reports', exact: true }).click();
  await page.getByRole('button', { name: 'Archive' }).first().click();
  await expect(page.getByText('ARCHIVED', { exact: true })).toBeVisible();
  await sections.getByRole('button', { name: 'Data quality', exact: true }).click();
  await expect(page.getByText('quality.missing_consent')).toBeVisible();
  await sections.getByRole('button', { name: 'Revenue', exact: true }).click();
  await expect(page.getByText('revenue.recognized')).toBeVisible();
  await page.getByLabel('Opportunity name').fill(`North ${stamp}`);
  await page.getByLabel('Currency').fill('USD');
  await page.getByRole('button', { name: 'Save opportunity' }).click();
  await expect(page.getByText('Opportunity saved. This is pipeline value, not recognized revenue.')).toBeVisible();
  await sections.getByRole('button', { name: 'Overview', exact: true }).click();
  await sections.getByRole('button', { name: 'Revenue', exact: true }).click();
  await expect(page.getByText(/USD pipeline 10000/)).toBeVisible();
  await sections.getByRole('button', { name: 'Exports', exact: true }).click();
  await page.getByRole('button', { name: 'Export CSV' }).first().click();
  await expect(page.getByText('Export is ready inside SalesOS. Nothing was emailed.')).toBeVisible();
  await sections.getByRole('button', { name: 'Email', exact: true }).click();
  await expect(page.getByText('email.sent')).toBeVisible();
  await sections.getByRole('button', { name: 'WhatsApp', exact: true }).click();
  await expect(page.getByText('whatsapp.drafts')).toBeVisible();
  await sections.getByRole('button', { name: 'Meetings', exact: true }).click();
  await expect(page.getByText('meetings.external')).toBeVisible();
  await sections.getByRole('button', { name: 'Agents', exact: true }).click();
  await expect(page.getByText('agents.completed')).toBeVisible();
  await sections.getByRole('button', { name: 'Model costs', exact: true }).click();
  await expect(page.getByText('usage.local_unmetered')).toBeVisible();
  const secondTab = await page.context().newPage();
  await secondTab.goto(page.url());
  await expect(secondTab.getByText('crm.active_leads')).toBeVisible();
  expect(secondTab.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  await page.reload();
  await expect(page.getByText('crm.active_leads')).toBeVisible();
  await secondTab.close();
  await sections.getByRole('button', { name: 'Funnel', exact: true }).click();
  await expect(page.getByText('Current stage population. This is not a cohort conversion.', { exact: true })).toBeVisible();
  await sections.getByRole('button', { name: 'Campaigns', exact: true }).click();
  await expect(page.getByText('Completed simulations are not live sends.')).toBeVisible();

  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await registerAndSignIn(other, `analytics-other-${stamp}@example.com`, `Other ${stamp}`, `Other Analytics ${stamp}`);
  await other.getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(other.getByText(`Weekly ${stamp}`)).toHaveCount(0);
  await otherContext.close();
});

async function registerAndSignIn(page: Page, email: string, name: string, organization: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an organization' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Organization').fill(organization);
  await page.getByLabel('Business email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.goto(`/?verify=${await captured(email)}`);
  await page.getByLabel('Business email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

async function captured(email: string): Promise<string> {
  const { createRequire } = await import('node:module');
  const { resolve } = await import('node:path');
  const { Client } = createRequire(resolve(process.cwd(), '../../packages/database/package.json'))('pg') as { Client: new (config: { connectionString: string }) => { connect(): Promise<void>; end(): Promise<void>; query<T>(text: string, values?: unknown[]): Promise<{ rows: T[] }> } };
  const hmac = createHmac('sha256', Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64')).update(email.trim().toLowerCase()).digest('hex');
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const row = await client.query<{ token: string }>('SELECT token FROM captured_messages WHERE kind = $1 AND recipient_hmac = $2 ORDER BY created_at DESC LIMIT 1', ['email_verification', hmac]);
      if (row.rows[0]?.token) return row.rows[0].token;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
    }
    throw new Error('verification mail was not captured');
  } finally {
    await client.end();
  }
}
