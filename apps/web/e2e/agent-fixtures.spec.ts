import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { repoRoot } from './env';
import { expectNoDatabaseId, registerAndSignIn } from './support';

const password = 'browser-agent-fixture-pass';
const agents = [
  ['LEAD_DISCOVERY', 'Lead Discovery Agent'],
  ['LEAD_QUALIFICATION', 'Lead Qualification Agent'],
  ['CAMPAIGN_STRATEGY', 'Campaign Strategy Agent'],
  ['EMAIL_CONVERSATION', 'Email Conversation Agent'],
  ['WHATSAPP_CONVERSATION', 'WhatsApp Conversation Agent'],
  ['MEETING_SCHEDULING', 'Meeting Scheduling Agent'],
  ['PRODUCT_KNOWLEDGE', 'Product Knowledge Agent'],
  ['COMPLIANCE_POLICY', 'Compliance and Policy Agent'],
];

test('each specialist agent runs a labeled fixture and cannot send', async ({ page }) => {
  test.setTimeout(300_000);
  mkdirSync(resolve(repoRoot, 'docs/verification/product-phase-2-1'), { recursive: true });
  const stamp = Date.now().toString();
  await registerAndSignIn(page, `agent-fixture-${stamp}@example.com`, `Agent Owner ${stamp}`, `Agent Org ${stamp}`, password);
  await page.getByRole('button', { name: 'Agent Control', exact: true }).click();
  for (const [agent, title] of agents) {
    await page.getByRole('button', { name: 'Directory', exact: true }).click();
    await page.getByRole('button', { name: `Open ${agent}` }).click();
    await expect(page.locator('h1')).toHaveText(title);
    await expect(page.getByText('BLOCKED_BY_POLICY')).toBeVisible();
    await expect(page.getByText('It is not a live model call and cannot send.')).toBeVisible();
    expectNoDatabaseId(page);
    await page.getByRole('button', { name: 'Run labeled fixture' }).click();
    await expect(page.getByText(/Latest labeled fixture state (COMPLETED|BLOCKED|FAILED|WAITING_APPROVAL|WAITING_EXTERNAL_EVIDENCE|ACTIVE)/)).toBeVisible();
    await expect(page.getByText('This is not a model execution.')).toBeVisible();
    await expect(page.getByText('BLOCKED_BY_POLICY')).toBeVisible();
    await page.screenshot({ path: resolve(repoRoot, `docs/verification/product-phase-2-1/agent-${agent.toLowerCase().replaceAll('_', '-')}.png`) });
    await page.getByRole('button', { name: 'Back to Agent Control' }).click();
  }
});
