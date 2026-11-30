import { createHmac } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { apiOrigin, e2eProcessEnv, loadRootEnv, webOrigin } from './env';

const env = e2eProcessEnv(loadRootEnv());
const password = 'browser-workflow-pass';

test('signed-in agent control keeps external actions blocked', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const stamp = Date.now().toString();
  const organization = `Workflow Org ${stamp}`;
  await registerAndSignIn(page, `workflow-${stamp}@example.com`, `Workflow Owner ${stamp}`, organization);
  await page.getByRole('button', { name: 'Agent Control', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace\/control$/);
  expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  await expect(page.getByText('EXTERNAL ACTIONS BLOCKED')).toBeVisible();
  await page.getByRole('button', { name: 'Directory', exact: true }).click();
  for (const agent of ['LEAD_DISCOVERY', 'LEAD_QUALIFICATION', 'CAMPAIGN_STRATEGY', 'EMAIL_CONVERSATION', 'WHATSAPP_CONVERSATION', 'MEETING_SCHEDULING', 'PRODUCT_KNOWLEDGE', 'COMPLIANCE_POLICY']) {
    await expect(page.getByText(agent, { exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await page.getByRole('button', { name: 'Reject send tool' }).click();
  await expect(page.getByText(/UNKNOWN_TOOL|EXTERNAL_ACTION_BLOCKED/)).toBeVisible();
  await page.getByLabel('Workflow name').fill(`Research ${stamp}`);
  await page.getByRole('button', { name: 'Publish and start' }).click();
  await expect(page.getByText(/Internal workflow completed|Workflow is (COMPLETED|BLOCKED|WAITING_APPROVAL|WAITING_EXTERNAL_EVIDENCE)/)).toBeVisible();
  await expect(page.getByText('BLOCKED_BY_POLICY')).toBeVisible();

  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await page.getByLabel('Workflow template').selectOption('QUALIFIED_LEAD_TO_MEETING_PREPARATION');
  await page.getByLabel('Workflow name').fill(`Composite ${stamp}`);
  await page.getByRole('button', { name: 'Publish and start' }).click();
  await expect(page.getByText(/Workflow is (WAITING_APPROVAL|WAITING_EXTERNAL_EVIDENCE|BLOCKED)/)).toBeVisible();

  const reviewerContext = await browser.newContext();
  const reviewer = await reviewerContext.newPage();
  await registerAndSignIn(reviewer, `workflow-review-${stamp}@example.com`, `Workflow Reviewer ${stamp}`, `Reviewer Org ${stamp}`);
  await grantReviewer(organization, `Workflow Reviewer ${stamp}`);
  await reviewer.reload();
  await reviewer.getByRole('button', { name: 'AI & Workspace Settings' }).click();
  await reviewer.getByLabel('Active workspace').selectOption({ label: organization });
  await expect(reviewer.locator('.ws-name')).toContainText(organization);
  await reviewer.getByRole('button', { name: 'Agent Control', exact: true }).click();
  await reviewer.getByRole('button', { name: 'Runs', exact: true }).click();
  await reviewer.getByRole('button', { name: 'Open run' }).first().click();
  const approve = reviewer.getByRole('button', { name: 'Approve step' });
  if (await approve.count()) {
    await approve.click();
    await expect(reviewer.getByText('Approval recorded. Nothing was sent.')).toBeVisible();
  }
  await reviewerContext.close();

  await page.getByRole('button', { name: 'Runs', exact: true }).click();
  await page.getByRole('button', { name: 'Open run' }).first().click();
  const pause = page.getByRole('button', { name: 'Pause workflow' });
  if (await pause.count()) {
    await pause.click();
    await expect(page.getByText('Workflow paused.')).toBeVisible();
    await page.getByRole('button', { name: 'Resume workflow' }).click();
    await expect(page.getByText(/Workflow is /)).toBeVisible();
  }
  const cancel = page.getByRole('button', { name: 'Cancel workflow' });
  if (await cancel.count()) {
    await cancel.click();
    await expect(page.getByText('Workflow cancelled. Sent messages stay at zero.')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Handoffs', exact: true }).click();
  const resolve = page.getByRole('button', { name: 'Resolve handoff' });
  if (await resolve.count()) await resolve.first().click();
  await page.getByRole('group', { name: 'Workflow sections' }).getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(page.getByText(/Emails sent: 0/)).toBeVisible();
  await expect(page.getByText(/WhatsApp sent: 0/)).toBeVisible();
  await expect(page.getByText(/External meetings: 0/)).toBeVisible();

  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await registerAndSignIn(other, `workflow-other-${stamp}@example.com`, `Other Owner ${stamp}`, `Other Workflow Org ${stamp}`);
  await other.getByRole('button', { name: 'Agent Control', exact: true }).click();
  await other.getByRole('button', { name: 'Runs', exact: true }).click();
  await expect(other.getByText(`Research ${stamp}`)).toHaveCount(0);
  await otherContext.close();
});

test('workflow builder and specialist screens stay on the server', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const stamp = Date.now().toString();
  const organization = `Builder Org ${stamp}`;
  await registerAndSignIn(page, `builder-${stamp}@example.com`, `Builder Owner ${stamp}`, organization);
  await page.getByRole('button', { name: 'Agent Control', exact: true }).click();
  await page.getByRole('button', { name: 'Directory', exact: true }).click();
  for (const agent of ['LEAD_DISCOVERY', 'LEAD_QUALIFICATION', 'CAMPAIGN_STRATEGY', 'EMAIL_CONVERSATION', 'WHATSAPP_CONVERSATION', 'MEETING_SCHEDULING', 'PRODUCT_KNOWLEDGE', 'COMPLIANCE_POLICY']) {
    await page.getByRole('button', { name: `Open ${agent}` }).click();
    await expect(page.getByRole('heading', { level: 2, name: /Agent$/ })).toBeVisible();
    await expect(page.getByText('Permitted tools')).toBeVisible();
    await expect(page.getByText('BLOCKED_BY_POLICY')).toBeVisible();
    expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    await page.getByRole('button', { name: 'Back to Agent Control' }).click();
    await page.getByRole('button', { name: 'Directory', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await page.getByRole('button', { name: 'Open workflow builder' }).click();
  await expect(page).toHaveURL(/\/workspace\/workflow$/);
  await page.getByRole('button', { name: 'Create workflow' }).click();
  await page.getByLabel('New workflow name').fill(`Builder ${stamp}`);
  await page.getByLabel('Starting point').selectOption('BLANK');
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(page).toHaveURL(/\/workspace\/workflow\/edit$/);
  expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByLabel('Agent 2').selectOption('LEAD_QUALIFICATION');
  await page.getByLabel('Dependency 2').selectOption('knowledge');
  await page.getByLabel('Approval 2').selectOption('required');
  await page.getByLabel('Step budget').fill('8');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved on the server.')).toBeVisible();
  await page.getByLabel('Dependency 1').selectOption('step-2');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Validation CYCLE.')).toBeVisible();
  await page.getByLabel('Dependency 1').selectOption('');
  await page.getByLabel('Tool 2').selectOption('mailbox.send');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Validation EXTERNAL_ACTION_BLOCKED on step-2.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove step' }).nth(1).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved on the server.')).toBeVisible();
  await page.getByRole('button', { name: 'Publish version' }).click();
  await page.getByRole('button', { name: 'Confirm publish' }).click();
  await expect(page).toHaveURL(/\/workspace\/workflow\/view$/);
  await page.getByRole('button', { name: 'Clone published version' }).click();
  await expect(page).toHaveURL(/\/workspace\/workflow\/edit$/);
  await page.getByRole('navigation').getByRole('button', { name: 'Agent Control' }).click();
  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await page.getByRole('button', { name: 'Open workflow builder' }).click();
  await page.getByRole('listitem').filter({ hasText: `Builder ${stamp}` }).filter({ hasNotText: 'copy' }).getByRole('button', { name: 'View' }).click();
  await page.getByLabel('Evidence flag').selectOption('LABELED_FIXTURE');
  await page.getByRole('button', { name: 'Start authorized run' }).click();
  await expect(page.getByText(/Run is .+\. Nothing was sent\./)).toBeVisible();
  await page.reload();
  await expect(page.getByText('Execution preview')).toBeVisible();
  await page.getByRole('button', { name: 'Edit draft' }).click();
  await expect(page).toHaveURL(/\/workspace\/workflow\/edit$/);
  const storage = await page.evaluate(() => sessionStorage.getItem('salesos.navigation'));
  const second = await page.context().newPage();
  await second.addInitScript((value) => sessionStorage.setItem('salesos.navigation', value || '{}'), storage);
  await second.goto(page.url());
  await expect(second.getByRole('button', { name: 'Save draft' })).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved on the server.')).toBeVisible();
  await second.getByRole('button', { name: 'Save draft' }).click();
  await expect(second.getByText(/another tab/)).toBeVisible();
  await second.close();
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await registerAndSignIn(other, `builder-other-${stamp}@example.com`, `Other Builder ${stamp}`, `Other Builder Org ${stamp}`);
  await other.getByRole('button', { name: 'Agent Control', exact: true }).click();
  await other.getByRole('button', { name: 'Templates', exact: true }).click();
  await other.getByRole('button', { name: 'Open workflow builder' }).click();
  await expect(other.getByRole('listitem').filter({ hasText: `Builder ${stamp}` })).toHaveCount(0);
  await otherContext.close();
});

test('workflow domain records open from the inspector', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const stamp = Date.now().toString();
  const organization = `Domain Org ${stamp}`;
  const owner = `Domain Owner ${stamp}`;
  const customer = `+1555${stamp.slice(-7)}`;
  const meetingTitle = `Workflow review ${stamp}`;
  await registerAndSignIn(page, `domain-${stamp}@example.com`, owner, organization);
  await seedDomainSources(organization, owner, stamp, customer, meetingTitle);
  await publishRun(page, `Campaign ${stamp}`, 'campaign', 'CAMPAIGN_STRATEGY');
  await openRun(page, `Campaign ${stamp}`);
  await expect(page.getByText('AUTHENTIC_INTERNAL_RECORD')).toBeVisible();
  await expect(page.getByText('AUTHENTIC_PROVIDER_EVENT')).toHaveCount(0);
  await page.getByRole('button', { name: 'Approve step' }).click();
  await expect(page.getByText('SELF_APPROVAL')).toBeVisible();
  await expect(page.getByText('State WAITING_APPROVAL.')).toBeVisible();
  await page.getByRole('button', { name: 'Open domain record' }).click();
  await expect(page).toHaveURL(/\/workspace\/campaigns\/view$/);
  expect(page.url()).not.toMatch(databaseId);
  await expect(page.getByText('Internal preparation campaign')).toBeVisible();
  await expect(page.getByText('NOT_AUTHORIZED')).toBeVisible();
  await expect(page.getByText('Live delivery false')).toBeVisible();
  await expect(page.getByText('EXTERNAL DELIVERY — NOT AUTHORIZED. Automated reply detection is unavailable')).toBeVisible();
  await expect(page.getByText('This preparation is not delivery.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Internal preparation campaign')).toBeVisible();
  const storage = await page.evaluate(() => sessionStorage.getItem('salesos.navigation'));
  const second = await page.context().newPage();
  await second.addInitScript((value) => sessionStorage.setItem('salesos.navigation', value || '{}'), storage);
  await second.goto('/workspace/campaigns/view');
  await expect(second.getByText('Internal preparation campaign')).toBeVisible();
  expect(second.url()).not.toMatch(databaseId);
  await second.close();

  await publishRun(page, `Email ${stamp}`, 'email', 'EMAIL_CONVERSATION');
  await openRun(page, `Email ${stamp}`);
  await expect(page.getByText('LOCAL_CAPTURE')).toBeVisible();
  await page.getByRole('button', { name: 'Open domain record' }).click();
  await expect(page).toHaveURL(/\/workspace\/inbox\/view$/);
  expect(page.url()).not.toMatch(databaseId);
  await expect(page.getByText('Status DRAFT')).toBeVisible();
  await expect(page.getByText('Draft prepared from stored conversation context. It was not sent.')).toBeVisible();
  await expect(page.getByText('SEND DISABLED. No SEND NOW action while live sending is off.')).toBeVisible();

  await publishRun(page, `WhatsApp ${stamp}`, 'whatsapp', 'WHATSAPP_CONVERSATION');
  await openRun(page, `WhatsApp ${stamp}`);
  await expect(page.getByText('LOCAL_CAPTURE')).toBeVisible();
  await page.getByRole('button', { name: 'Open domain record' }).click();
  await expect(page).toHaveURL(/\/workspace\/whatsapp\/view$/);
  expect(page.url()).not.toMatch(databaseId);
  await expect(page.getByRole('heading', { name: customer })).toBeVisible();
  await expect(page.getByText('Draft AWAITING_REVIEW. Draft prepared from stored conversation context. It was not sent.')).toBeVisible();
  await expect(page.getByText('LOCAL_CAPTURE')).toBeVisible();
  await expect(page.getByText('LIVE WHATSAPP SEND — NOT AUTHORIZED')).toBeVisible();

  await publishRun(page, `Meeting ${stamp}`, 'meeting', 'MEETING_SCHEDULING', 'evidence-present');
  await openRun(page, `Meeting ${stamp}`);
  await expect(page.getByText('LOCAL_CAPTURE')).toBeVisible();
  await expect(page.getByText('AUTHENTIC_PROVIDER_EVENT')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open domain record' }).click();
  await expect(page).toHaveURL(/\/workspace\/meetings\/view$/);
  expect(page.url()).not.toMatch(databaseId);
  await expect(page.getByRole('heading', { name: meetingTitle })).toBeVisible();
  await expect(page.getByText('DRAFT · LOCAL_ONLY · AI_PROPOSAL')).toBeVisible();
  await expect(page.getByText('Provider event: none')).toBeVisible();
  await expect(page.getByText('Conference URL: none')).toBeVisible();

  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await registerAndSignIn(other, `domain-other-${stamp}@example.com`, `Other Domain ${stamp}`, `Other Domain Org ${stamp}`);
  await other.getByRole('navigation').getByRole('button', { name: 'Campaigns', exact: true }).click();
  await expect(other.getByText('Internal preparation campaign')).toHaveCount(0);
  await other.getByRole('navigation').getByRole('button', { name: 'AI Conversations' }).click();
  await other.getByRole('button', { name: 'Drafts', exact: true }).click();
  await expect(other.getByText('Draft prepared from stored conversation context. It was not sent.')).toHaveCount(0);
  await other.getByRole('navigation').getByRole('button', { name: 'WhatsApp AI' }).click();
  await other.getByRole('button', { name: 'Conversations', exact: true }).click();
  await expect(other.getByText(customer)).toHaveCount(0);
  await other.getByRole('navigation').getByRole('button', { name: 'Meetings & Notes' }).click();
  await other.getByRole('button', { name: 'Meetings', exact: true }).click();
  await expect(other.getByText(meetingTitle)).toHaveCount(0);
  const foreign = await domainIds(organization, `Campaign ${stamp}`);
  expect((await postJson(other, '/api/v1/management/campaigns/get', { id: foreign.campaignId })).status).toBe(404);
  expect((await postJson(other, '/api/v1/management/drafts/get', { id: foreign.draftId })).status).toBe(404);
  expect((await postJson(other, '/api/v1/management/whatsapp/conversations/get', { id: foreign.conversationId })).status).toBe(404);
  expect((await postJson(other, '/api/v1/management/calendar/meetings/get', { id: foreign.meetingId })).status).toBe(404);
  expect((await postJson(other, '/api/v1/navigation/contexts', { resourceType: 'mailbox_draft', resourceId: foreign.draftId, action: 'view', organizationContext: 'active' })).status).toBe(404);
  await otherContext.close();

  const readerContext = await browser.newContext();
  const reader = await readerContext.newPage();
  await registerAndSignIn(reader, `domain-reader-${stamp}@example.com`, `Domain Reader ${stamp}`, `Reader Org ${stamp}`);
  await grantReviewer(organization, `Domain Reader ${stamp}`, ['agents.read', 'agents.traces.read']);
  await reader.reload();
  await reader.getByRole('button', { name: 'AI & Workspace Settings' }).click();
  await reader.getByLabel('Active workspace').selectOption({ label: organization });
  await expect(reader.locator('.ws-name')).toContainText(organization);
  const inspected = await postJson(reader, '/api/v1/management/workflows/inspect', { id: foreign.runId });
  expect(inspected.status).toBe(200);
  expect(inspected.text).not.toContain('Draft prepared from stored conversation context');
  expect((await postJson(reader, '/api/v1/management/drafts/get', { id: foreign.draftId })).status).toBe(403);
  await readerContext.close();

  await suspendMember(organization, owner);
  const revoked = await postJson(page, '/api/v1/management/workflows/overview', {});
  expect(revoked.status).toBe(403);
  expect(revoked.text).not.toContain('emailsSent');
});

const databaseId = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

async function publishRun(page: Page, name: string, stepKey: string, agent: string, condition = ''): Promise<void> {
  await page.getByRole('navigation').getByRole('button', { name: 'Agent Control' }).click();
  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await page.getByRole('button', { name: 'Open workflow builder' }).click();
  await page.getByRole('button', { name: 'Create workflow' }).click();
  await page.getByLabel('New workflow name').fill(name);
  await page.getByLabel('Starting point').selectOption('BLANK');
  await page.getByRole('button', { name: 'Create draft' }).click();
  await page.getByLabel('Step key 1').fill(stepKey);
  await page.getByLabel('Agent 1').selectOption(agent);
  if (condition) await page.getByLabel('Condition 1').selectOption(condition);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved on the server.')).toBeVisible();
  await page.getByRole('button', { name: 'Publish version' }).click();
  await page.getByRole('button', { name: 'Confirm publish' }).click();
  await expect(page).toHaveURL(/\/workspace\/workflow\/view$/);
  await page.getByLabel('Evidence flag').selectOption('AUTHENTIC');
  await page.getByRole('button', { name: 'Start authorized run' }).click();
  await expect(page.getByText(/Run is WAITING_APPROVAL\. Nothing was sent\./)).toBeVisible();
}

async function openRun(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation').getByRole('button', { name: 'Agent Control' }).click();
  await page.getByRole('button', { name: 'Runs', exact: true }).click();
  await page.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Open run' }).click();
  await expect(page.getByText('Version pinned')).toBeVisible();
}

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

async function grantReviewer(organization: string, displayName: string, permissions = ['agents.read', 'agents.approvals.review', 'agents.traces.read', 'agents.handoffs.manage']): Promise<void> {
  const { createRequire } = await import('node:module');
  const { resolve } = await import('node:path');
  const { Client } = createRequire(resolve(process.cwd(), '../../packages/database/package.json'))('pg') as { Client: new (config: { connectionString: string }) => { connect(): Promise<void>; end(): Promise<void>; query(text: string, values?: unknown[]): Promise<unknown> } };
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(`INSERT INTO memberships (tenant_id, user_id, status) SELECT t.id, u.id, 'ACTIVE' FROM tenants t, users u WHERE t.name = $1 AND u.display_name = $2 ON CONFLICT DO NOTHING`, [organization, displayName]);
    const role = await client.query(
      `WITH member AS (SELECT t.id AS tenant_id, u.id AS user_id FROM tenants t, users u WHERE t.name = $1 AND u.display_name = $2), created AS (INSERT INTO roles (tenant_id, name, is_system) SELECT tenant_id, 'Workflow reviewer', false FROM member ON CONFLICT (tenant_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id, tenant_id) SELECT created.id, created.tenant_id, member.user_id FROM created, member`,
      [organization, displayName],
    ) as { rows: Array<{ id: string; tenant_id: string; user_id: string }> };
    const row = role.rows[0];
    if (!row) throw new Error('reviewer role was not created');
    for (const permission of permissions) {
      await client.query(`INSERT INTO role_permissions (tenant_id, role_id, permission) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [row.tenant_id, row.id, permission]);
    }
    await client.query(`INSERT INTO membership_roles (tenant_id, user_id, role_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [row.tenant_id, row.user_id, row.id]);
  } finally {
    await client.end();
  }
}

async function seedDomainSources(organization: string, displayName: string, stamp: string, customer: string, meetingTitle: string): Promise<void> {
  const { createRequire } = await import('node:module');
  const { resolve } = await import('node:path');
  const { Client } = createRequire(resolve(process.cwd(), '../../packages/database/package.json'))('pg') as { Client: new (config: { connectionString: string }) => { connect(): Promise<void>; end(): Promise<void>; query(text: string, values?: unknown[]): Promise<{ rows: Array<{ tenant_id: string; user_id: string }> }> } };
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    const owner = await client.query(`SELECT t.id AS tenant_id, u.id AS user_id FROM tenants t JOIN memberships m ON m.tenant_id = t.id JOIN users u ON u.id = m.user_id WHERE t.name = $1 AND u.display_name = $2`, [organization, displayName]);
    const row = owner.rows[0];
    if (!row) throw new Error('domain owner was not found');
    const account = await client.query(`INSERT INTO crm_accounts (tenant_id, legal_name, display_name, created_by) VALUES ($1, 'North', 'North', $2) RETURNING id`, [row.tenant_id, row.user_id]) as { rows: Array<{ id: string }> };
    await client.query(`INSERT INTO crm_leads (tenant_id, account_id, source_type, suppression_state, created_by) VALUES ($1, $2, 'manual', 'CLEAR', $3)`, [row.tenant_id, account.rows[0]?.id, row.user_id]);
    const connection = await client.query(`INSERT INTO mailbox_connections (tenant_id, provider, provider_mailbox_id, address, connected_by, status, scopes) VALUES ($1, 'local', $2, $3, $4, 'CONFIGURED_UNVERIFIED', '[]'::jsonb) RETURNING id`, [row.tenant_id, stamp, `${stamp}@example.com`, row.user_id]) as { rows: Array<{ id: string }> };
    const thread = await client.query(`INSERT INTO mailbox_threads (tenant_id, connection_id, provider_thread_id, subject) VALUES ($1, $2, $3, 'Stored local capture') RETURNING id`, [row.tenant_id, connection.rows[0]?.id, stamp]) as { rows: Array<{ id: string }> };
    await client.query(`INSERT INTO mailbox_messages (tenant_id, connection_id, thread_id, provider_message_id, direction, sender, provenance, text_body) VALUES ($1, $2, $3, $4, 'INBOUND', 'buyer@example.com', 'LOCAL_CAPTURE', 'Stored local capture. This is not provider delivery.')`, [row.tenant_id, connection.rows[0]?.id, thread.rows[0]?.id, stamp]);
    const chat = await client.query(`INSERT INTO whatsapp_connections (tenant_id, display_name, mode, waba_id, readiness, created_by) VALUES ($1, 'Line', 'MANUAL', $2, 'CONFIGURED_UNVERIFIED', $3) RETURNING id`, [row.tenant_id, `9${stamp}`, row.user_id]) as { rows: Array<{ id: string }> };
    const phone = await client.query(`INSERT INTO whatsapp_phone_numbers (tenant_id, connection_id, waba_id, provider_phone_id, display_number, verification_state) VALUES ($1, $2, $3, $4, $5, 'UNVERIFIED') RETURNING id`, [row.tenant_id, chat.rows[0]?.id, `9${stamp}`, `1${stamp}`, customer]) as { rows: Array<{ id: string }> };
    const conversation = await client.query(`INSERT INTO whatsapp_conversations (tenant_id, phone_id, customer_e164, state, window_state, last_inbound_at) VALUES ($1, $2, $3, 'OPEN', 'WINDOW_OPEN', now()) RETURNING id`, [row.tenant_id, phone.rows[0]?.id, customer]) as { rows: Array<{ id: string }> };
    await client.query(`INSERT INTO whatsapp_messages (tenant_id, conversation_id, provider_message_id, direction, message_type, body, provider_timestamp, origin, processing_status) VALUES ($1, $2, $3, 'INBOUND', 'text', 'Stored local capture', now(), 'LOCAL_CAPTURE', 'STORED')`, [row.tenant_id, conversation.rows[0]?.id, `wamid.${stamp}`]);
    await client.query(`INSERT INTO calendar_rules (tenant_id, organizer_id, time_zone, working_hours, created_by) VALUES ($1, $2, 'UTC', $3::jsonb, $2)`, [row.tenant_id, row.user_id, JSON.stringify([{ weekday: 1, startMinute: 540, endMinute: 1020 }])]);
    await client.query(`INSERT INTO calendar_meeting_types (tenant_id, name, duration_minutes, location_type, time_zone, created_by) VALUES ($1, $2, 30, 'VIRTUAL_PENDING', 'UTC', $3)`, [row.tenant_id, meetingTitle, row.user_id]);
  } finally {
    await client.end();
  }
}

async function domainIds(organization: string, goal: string): Promise<{ campaignId: string; draftId: string; conversationId: string; meetingId: string; runId: string }> {
  const { createRequire } = await import('node:module');
  const { resolve } = await import('node:path');
  const { Client } = createRequire(resolve(process.cwd(), '../../packages/database/package.json'))('pg') as { Client: new (config: { connectionString: string }) => { connect(): Promise<void>; end(): Promise<void>; query<T>(text: string, values?: unknown[]): Promise<{ rows: T[] }> } };
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    const row = await client.query<{ campaign_id: string; draft_id: string; conversation_id: string; meeting_id: string; run_id: string }>(
      `SELECT c.id AS campaign_id, d.id AS draft_id, chat.id AS conversation_id, meeting.id AS meeting_id, run.id AS run_id
       FROM tenants t
       JOIN campaigns c ON c.tenant_id = t.id AND c.name = 'Internal preparation campaign'
       JOIN mailbox_drafts d ON d.tenant_id = t.id
       JOIN whatsapp_conversations chat ON chat.tenant_id = t.id
       JOIN calendar_meetings meeting ON meeting.tenant_id = t.id AND meeting.source_kind = 'AI_PROPOSAL'
       JOIN agent_workflow_runs run ON run.tenant_id = t.id AND run.goal = $2
       WHERE t.name = $1
       LIMIT 1`,
      [organization, goal],
    );
    const found = row.rows[0];
    if (!found) throw new Error('workflow domain rows were not found');
    return { campaignId: found.campaign_id, draftId: found.draft_id, conversationId: found.conversation_id, meetingId: found.meeting_id, runId: found.run_id };
  } finally {
    await client.end();
  }
}

async function suspendMember(organization: string, displayName: string): Promise<void> {
  const { createRequire } = await import('node:module');
  const { resolve } = await import('node:path');
  const { Client } = createRequire(resolve(process.cwd(), '../../packages/database/package.json'))('pg') as { Client: new (config: { connectionString: string }) => { connect(): Promise<void>; end(): Promise<void>; query(text: string, values?: unknown[]): Promise<unknown> } };
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(`UPDATE memberships SET status = 'SUSPENDED' FROM tenants t, users u WHERE memberships.tenant_id = t.id AND memberships.user_id = u.id AND t.name = $1 AND u.display_name = $2`, [organization, displayName]);
  } finally {
    await client.end();
  }
}

async function postJson(page: Page, path: string, body: Record<string, unknown>): Promise<{ status: number; text: string }> {
  const cookies = await page.context().cookies(apiOrigin);
  const response = await page.request.post(`${apiOrigin}${path}`, {
    data: body,
    headers: { cookie: cookies.map((item) => `${item.name}=${item.value}`).join('; '), 'x-salesos-csrf': '1', origin: webOrigin },
  });
  return { status: response.status(), text: await response.text() };
}
