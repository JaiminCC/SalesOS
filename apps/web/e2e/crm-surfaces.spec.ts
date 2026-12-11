import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { repoRoot } from './env';
import { capturedMessage, expectNoDatabaseId, registerAndSignIn } from './support';

const password = 'browser-crm-surface-pass';
const shots = resolve(repoRoot, 'docs/verification/product-phase-2-1');

test('suppression, duplicates, and contact windows persist and change eligibility', async ({ page, browser }) => {
  test.setTimeout(180_000);
  mkdirSync(shots, { recursive: true });
  const stamp = Date.now().toString();
  const organization = `Surface Org ${stamp}`;
  const owner = `Surface Owner ${stamp}`;
  await registerAndSignIn(page, `surface-${stamp}@example.com`, owner, organization, password);
  await page.getByRole('button', { name: 'Lead Discovery', exact: true }).click();
  await page.getByRole('button', { name: 'Add company' }).click();
  await page.getByLabel('Legal name').fill('Harbor Freight');
  await page.getByLabel('Country').fill('US');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Harbor Freight')).toBeVisible();

  await page.getByRole('button', { name: 'Suppression', exact: true }).click();
  await page.getByRole('button', { name: 'Add suppression' }).click();
  await page.getByLabel('Scope').selectOption('account');
  await page.getByLabel('Company').selectOption({ label: 'Harbor Freight' });
  await page.getByLabel('Reason').fill('customer opt-out');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Suppression saved. No message was sent.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Suppression', exact: true }).click();
  await expect(page.getByText('customer opt-out')).toBeVisible();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await expect(page.getByText('Reason customer opt-out. Scope account. Active true.')).toBeVisible();
  await expect(page.getByText('does not grant consent')).toBeVisible();
  expectNoDatabaseId(page);
  await page.screenshot({ path: resolve(shots, 'crm-suppression.png') });

  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Leads', exact: true }).click();
  await page.getByRole('button', { name: 'Create lead' }).click();
  await page.getByLabel('Company').selectOption({ label: 'Harbor Freight' });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Lead saved. It is not authorized for outreach.')).toBeVisible();
  const leads = page.getByRole('table', { name: 'Leads' });
  await expect(leads.getByText('Harbor Freight')).toBeVisible();
  await leads.getByRole('button', { name: 'View' }).click();
  await expect(page.getByText(/Stage NEW/)).toBeVisible();
  await page.getByRole('button', { name: 'Check eligibility' }).click();
  await expect(page.getByText(/Eligibility SUPPRESSED\. Quiet hours/)).toBeVisible();

  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Suppression', exact: true }).click();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('button', { name: 'Remove suppression' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('Suppression removed.')).toBeVisible();
  await page.getByRole('button', { name: 'Leads', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Leads' }).getByText('Harbor Freight')).toBeVisible();
  await page.getByRole('table', { name: 'Leads' }).getByRole('button', { name: 'View' }).click();
  await expect(page.getByText(/Stage NEW/)).toBeVisible();
  await page.getByRole('button', { name: 'Check eligibility' }).click();
  await expect(page.getByText(/Eligibility (?!SUPPRESSED)\S+\. Quiet hours/)).toBeVisible();

  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Companies', exact: true }).click();
  await page.getByRole('button', { name: 'Add company' }).click();
  await page.getByLabel('Legal name').fill('Duplicate Yard');
  await page.getByLabel('Country').fill('US');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByLabel('CSV').fill('companyName,website,industry,country\nDuplicate Yard,https://yard.example,Logistics,US\n');
  await page.getByRole('button', { name: 'Run import' }).click();
  await expect(page.getByText(/Import (COMPLETED|PARTIAL|FAILED)/)).toBeVisible();
  await page.getByRole('button', { name: 'Duplicates', exact: true }).click();
  await expect(page.getByText('Normalized legal name and country')).toBeVisible();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await expect(page.getByText('Status OPEN')).toBeVisible();
  await expect(page.getByText('Contacts and conversations are not rewritten.')).toBeVisible();
  await page.screenshot({ path: resolve(shots, 'crm-duplicates.png') });
  await page.getByRole('button', { name: 'Review merge' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Merge' }).click();
  await expect(page.getByText('Duplicate review recorded.')).toBeVisible();
  await page.getByRole('button', { name: 'Companies', exact: true }).click();
  await expect(page.getByText('Duplicate Yard')).toBeVisible();

  await page.getByRole('button', { name: 'Contact windows', exact: true }).click();
  await expect(page.getByLabel('Weekdays')).toHaveValue('1,2,3,4,5');
  await page.getByLabel('IANA time zone').fill('UTC');
  await page.getByLabel('Weekdays').fill('0,1,2,3,4,5,6');
  await page.getByLabel('Start minute').fill('0');
  await page.getByLabel('End minute').fill('1');
  await page.getByLabel('Holidays').fill('');
  await page.getByRole('button', { name: 'Save policy' }).click();
  await expect(page.getByText('Contact window saved. No message was sent.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Contact windows', exact: true }).click();
  await expect(page.getByLabel('Start minute')).toHaveValue('0');
  await expect(page.getByLabel('End minute')).toHaveValue('1');
  await page.getByLabel('Start minute').fill('90');
  await page.getByLabel('End minute').fill('90');
  await page.getByRole('button', { name: 'Save policy' }).click();
  await expect(page.getByText('The contact window must start before it ends. Overnight windows are not supported.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Contact windows', exact: true }).click();
  await expect(page.getByLabel('End minute')).toHaveValue('1');
  await page.getByLabel('IANA time zone').fill('Not/A/Zone');
  await page.getByLabel('Start minute').fill('0');
  await page.getByRole('button', { name: 'Save policy' }).click();
  await expect(page.getByText('Use an IANA time zone')).toBeVisible();
  await page.screenshot({ path: resolve(shots, 'crm-contact-windows.png') });
  expectNoDatabaseId(page);

  const viewerEmail = `viewer-${stamp}@example.com`;
  await page.getByRole('button', { name: 'Users & Roles' }).click();
  await page.getByLabel('Invite email').fill(viewerEmail);
  await page.getByRole('button', { name: 'Invite user' }).click();
  await expect(page.getByText('Invitation captured locally. No external email was sent.')).toBeVisible();
  const viewerContext = await browser.newContext();
  const viewer = await viewerContext.newPage();
  await registerAndSignIn(viewer, viewerEmail, `Viewer ${stamp}`, `Viewer Org ${stamp}`, password);
  const invitation = await capturedMessage('invitation', viewerEmail);
  await viewer.goto(`/?invite=${encodeURIComponent(invitation)}`);
  await viewer.getByRole('button', { name: 'AI & Workspace Settings' }).click();
  await viewer.getByLabel('Active workspace').selectOption({ label: organization });
  await page.reload();
  await page.getByRole('button', { name: 'Users & Roles' }).click();
  await page.getByLabel(`Role for Viewer ${stamp}`).selectOption('VIEWER');
  await expect(page.getByText('Role updated. That member’s sessions were revoked.')).toBeVisible();
  await viewer.reload();
  await expect(viewer.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await viewer.getByLabel('Business email').fill(viewerEmail);
  await viewer.getByLabel('Password').fill(password);
  await viewer.getByRole('button', { name: 'Sign in' }).click();
  await viewer.getByRole('button', { name: 'AI & Workspace Settings' }).click();
  await viewer.getByLabel('Active workspace').selectOption({ label: organization });
  const denied = await viewer.evaluate(async () => {
    const response = await fetch('/backend/api/v1/management/suppression/create', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Salesos-Csrf': '1' },
      body: JSON.stringify({ scope: 'organization', reason: 'viewer must not write' }),
    });
    return response.status;
  });
  expect(denied).toBe(403);
  await viewer.getByRole('button', { name: 'Lead Discovery', exact: true }).click();
  await viewer.getByRole('button', { name: 'Suppression', exact: true }).click();
  await expect(viewer.getByRole('button', { name: 'Add suppression' })).toHaveCount(0);
  await viewerContext.close();
});
