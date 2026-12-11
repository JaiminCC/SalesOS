import { createHash, createHmac } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { assertAnalytics, assertAudits, assertAudience, assertConsent, assertGraph, assertTrial, assertUsage } from './connected-journey-checks';
import { apiOrigin, e2eProcessEnv, loadRootEnv } from './env';
import { call, first, post, type Row } from './connected-journey-http';
import { queryRows } from './support';

const whatsAppSecret = e2eProcessEnv(loadRootEnv()).META_APP_SECRET ?? '';
const customerPhone = '+15551239999';

export async function prepareConnectedAudience(page: Page): Promise<void> {
  const accounts = await call(page, 'accounts/list', { q: 'Harbor', page: 1, pageSize: 20 });
  const harbor = first(accounts, (row) => row.displayName === 'Harbor Freight');
  const contacts = await call(page, 'contacts/list', { q: 'Ada', page: 1, pageSize: 20 });
  const ada = first(contacts, (row) => row.name === 'Ada North');
  await call(page, 'contacts/update', {
    id: ada.id,
    revision: ada.revision,
    accountId: ada.accountId,
    name: 'Ada North',
    email: 'ada@harbor.example',
    phone: customerPhone,
    verificationStatus: 'VERIFIED',
    consentState: 'KNOWN',
    source: 'FICTIONAL_LOCAL',
  });
  const leads = await call(page, 'leads/list', { q: 'Harbor', page: 1, pageSize: 20 });
  const harborLead = first(leads, (row) => row.accountId === harbor.id);
  await call(page, 'leads/update', { id: harborLead.id, revision: harborLead.revision, contactId: ada.id });
  const inland = await call(page, 'accounts/create', { legalName: 'Inland Depot', country: 'IN' });
  await call(page, 'leads/create', { accountId: inland.id, sourceType: 'manual', sourceRef: 'ineligible-country' });
  await call(page, 'contact-policies/update', {
    timezone: 'UTC',
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    startMinute: 0,
    endMinute: 1439,
    holidays: [],
    minimumIntervalHours: 0,
    maxAttempts: 3,
  });
}

export async function acceptConnectedJourney(input: { owner: Page; reviewer: Page; organization: string; stamp: string }): Promise<void> {
  await grantReviewer(input.organization, `Journey Reviewer ${input.stamp}`);
  const tenantId = await tenant(input.organization);
  await assertTrial(tenantId);
  await assertConsent(tenantId);
  const linked = await assertAudience(tenantId);
  const campaign = await prepareCampaign(input.owner, input.stamp, tenantId, linked.leadId, linked.contactId);
  await approveCampaign(input.owner, input.reviewer, campaign);
  await simulateCampaign(input.owner, campaign.id);
  await ingestMailbox(input.owner, input.stamp, linked.contactId, tenantId);
  await ingestWhatsApp(input.owner, input.stamp, tenantId, linked.contactId);
  await bookMeeting(input.owner, input.reviewer, input.stamp, linked);
  await runWorkflow(input.owner, input.stamp, tenantId);
  await assertUsage(input.owner, tenantId, linked.leadId);
  await assertAudits(tenantId);
  await assertAnalytics(input.owner, input.stamp, tenantId);
  await assertGraph(tenantId, linked);
}

async function prepareCampaign(page: Page, stamp: string, tenantId: string, leadId: string, contactId: string): Promise<{ id: string; revision: number; digest: string; sequenceVersionId: string }> {
  const product = await queryRows<{ version_id: string }>(
    `SELECT v.id AS version_id
     FROM products p
     JOIN product_versions v ON v.tenant_id = p.tenant_id AND v.product_id = p.id
     WHERE p.tenant_id = $1 AND p.name = 'Field Kit' AND v.status = 'PUBLISHED'
     ORDER BY v.version_number DESC LIMIT 1`,
    [tenantId],
  );
  const template = await queryRows<{ version_id: string }>(
    `SELECT current_version_id AS version_id FROM campaign_templates WHERE tenant_id = $1 AND name = $2`,
    [tenantId, `Intro ${stamp}`],
  );
  const segment = await queryRows<{ id: string }>(`SELECT id FROM audience_segments WHERE tenant_id = $1 AND name = $2`, [tenantId, `Operators ${stamp}`]);
  const sequence = await queryRows<{ id: string }>(`SELECT id FROM campaign_sequences WHERE tenant_id = $1 AND name = $2`, [tenantId, `Introduction sequence ${stamp}`]);
  const listed = await call(page, 'campaigns/list', { q: `Introduction ${stamp}`, page: 1, pageSize: 20 });
  const current = first(listed, (row) => row.name === `Introduction ${stamp}`);
  let revision = Number(current.revision);
  const pinned = await call(page, 'campaigns/update', {
    id: current.id,
    revision,
    name: current.name,
    description: current.description ?? '',
    goal: current.goal ?? 'Prepare a grounded draft',
    productVersionId: product[0]?.version_id,
  });
  revision = Number(pinned.revision);
  const withAudience = await call(page, 'campaign-audiences/assign', { id: current.id, revision, segmentId: segment[0]?.id });
  revision = Number(withAudience.revision);
  const withSequence = await call(page, 'sequences/assign', { id: current.id, revision, sequenceId: sequence[0]?.id });
  revision = Number(withSequence.revision);
  for (const state of ['CONFIGURING', 'AUDIENCE_READY', 'SEQUENCE_READY', 'PENDING_REVIEW']) {
    const moved = await call(page, 'campaigns/transition', { id: current.id, revision, state });
    revision = Number(moved.revision);
  }
  const draft = await call(page, 'campaign-simulation/personalize', {
    campaignId: current.id,
    leadId,
    templateVersionId: template[0]?.version_id,
    modelProvider: 'deterministic-template',
    modelName: 'template',
  });
  expect(draft.acceptedModel).toBe(false);
  expect(draft.sendAttempts).toBe(0);
  expect(draft.externalSend).toBe(false);
  const stored = await queryRows<{ body_text: string; model_provider: string | null; contact_id: string; template_version_id: string }>(
    `SELECT v.body_text, v.model_provider, d.contact_id, v.template_version_id
     FROM campaign_drafts d
     JOIN campaign_draft_versions v ON v.tenant_id = d.tenant_id AND v.draft_id = d.id
     WHERE d.campaign_id = $1`,
    [current.id],
  );
  expect(stored[0]?.body_text).toContain('Ada');
  expect(stored[0]?.contact_id).toBe(contactId);
  expect(stored[0]?.model_provider).toBeNull();
  expect(stored[0]?.template_version_id).toBe(template[0]?.version_id);
  const digest = sha({
    id: current.id,
    segmentVersionId: withAudience.segmentVersionId,
    sequenceVersionId: withSequence.sequenceVersionId,
    productVersionId: product[0]?.version_id,
  });
  return { id: String(current.id), revision, digest, sequenceVersionId: String(withSequence.sequenceVersionId) };
}

async function approveCampaign(owner: Page, reviewer: Page, campaign: { id: string; revision: number; digest: string; sequenceVersionId: string }): Promise<void> {
  const requested = await call(owner, 'campaign-approvals/request', {
    kind: 'CONFIGURATION',
    subjectId: campaign.id,
    versionRef: campaign.sequenceVersionId,
    digest: campaign.digest,
  });
  const denied = await post(owner, 'campaign-approvals/decide', { id: requested.id, decision: 'APPROVED', digest: campaign.digest });
  expect(denied.status).toBe(403);
  expect(JSON.stringify(denied.error)).toContain('SEPARATION_OF_DUTIES');
  await call(reviewer, 'campaign-approvals/decide', { id: requested.id, decision: 'APPROVED', digest: campaign.digest });
  const approved = await call(reviewer, 'campaigns/transition', { id: campaign.id, revision: campaign.revision, state: 'APPROVED' });
  await call(owner, 'campaigns/transition', { id: campaign.id, revision: approved.revision, state: 'SCHEDULED' });
  const row = await queryRows<{ state: string; requested_by: string; decided_by: string }>(
    `SELECT state, requested_by, decided_by FROM campaign_approvals WHERE subject_id = $1 AND kind = 'CONFIGURATION'`,
    [campaign.id],
  );
  expect(row[0]?.state).toBe('APPROVED');
  expect(row[0]?.requested_by).not.toBe(row[0]?.decided_by);
  const bound = await queryRows<{ version_ref: string; sequence_version_id: string }>(
    `SELECT a.version_ref, c.sequence_version_id
     FROM campaign_approvals a
     JOIN campaigns c ON c.tenant_id = a.tenant_id AND c.id = a.subject_id
     WHERE a.subject_id = $1 AND a.kind = 'CONFIGURATION'`,
    [campaign.id],
  );
  expect(bound[0]?.version_ref).toBe(bound[0]?.sequence_version_id);
}

async function simulateCampaign(page: Page, campaignId: string): Promise<void> {
  const started = await call(page, 'campaign-simulation/start', { id: campaignId });
  expect(started.sendAttempts).toBe(0);
  expect(Number(started.enrolled)).toBeGreaterThan(0);
  await call(page, 'campaign-simulation/advance', { id: campaignId });
  const rows = await queryRows<{ state: string; sending_status: string; live_delivery: boolean; runs: string }>(
    `SELECT c.state, c.sending_status, c.live_delivery, count(r.id)::text AS runs
     FROM campaigns c
     LEFT JOIN campaign_runs r ON r.tenant_id = c.tenant_id AND r.campaign_id = c.id
     WHERE c.id = $1
     GROUP BY c.state, c.sending_status, c.live_delivery`,
    [campaignId],
  );
  expect(Number(rows[0]?.runs)).toBeGreaterThan(0);
  expect(rows[0]?.sending_status).toBe('NOT_AUTHORIZED');
  expect(rows[0]?.live_delivery).toBe(false);
  const steps = await queryRows<{ outcome: string }>(
    `SELECT e.outcome
     FROM campaign_step_executions e
     JOIN campaign_enrollments n ON n.tenant_id = e.tenant_id AND n.id = e.enrollment_id
     WHERE n.campaign_id = $1`,
    [campaignId],
  );
  expect(steps.length).toBeGreaterThan(0);
  const simulated = ['SIMULATED_STEP', 'DRAFT_PREPARED', 'SIMULATION_COMPLETE', 'WAITING', 'REQUIRES_REVIEW'];
  expect(steps.every((row) => simulated.includes(row.outcome))).toBe(true);
}

async function ingestMailbox(page: Page, stamp: string, contactId: string, tenantId: string): Promise<void> {
  const mailbox = await call(page, 'mailboxes/capture', { address: `ada-inbox-${stamp}@harbor.example` });
  const imported = await call(page, 'mailbox-sync/import', {
    connectionId: mailbox.id,
    messages: [{
      providerMessageId: `local-${stamp}`,
      internetMessageId: `<local-${stamp}@harbor.example>`,
      sender: 'ada@harbor.example',
      subject: 'Warehouse receiving window',
      text: 'Please confirm the warehouse receiving window.',
      provenance: 'LOCAL_CAPTURE',
    }],
  });
  expect(Number(imported.queued ?? imported.imported ?? 1)).toBeGreaterThan(0);
  const threads = await call(page, 'threads/list', { q: 'Warehouse receiving window', page: 1, pageSize: 20 });
  const thread = first(threads, (row) => String(row.subject ?? '').includes('Warehouse'));
  await call(page, 'threads/link', { id: thread.id, subjectType: 'contact', subjectId: contactId });
  const draft = await call(page, 'drafts/save', {
    connectionId: mailbox.id,
    threadId: thread.id,
    subject: 'Re: Warehouse receiving window',
    body: 'Ada, the receiving window is an internal note. Nothing has been sent.',
    recipients: ['ada@harbor.example'],
  });
  const submitted = await call(page, 'drafts/submit', { id: draft.id });
  expect(submitted.status).toBe('PENDING_REVIEW');
  const stored = await queryRows<{ provenance: string; status: string; links: string }>(
    `SELECT m.provenance, d.status, count(l.id)::text AS links
     FROM mailbox_messages m
     JOIN mailbox_drafts d ON d.tenant_id = m.tenant_id AND d.thread_id = m.thread_id
     LEFT JOIN mailbox_thread_links l ON l.tenant_id = m.tenant_id AND l.thread_id = m.thread_id AND l.subject_id = $2
     WHERE m.tenant_id = $1 AND m.subject = 'Warehouse receiving window'
     GROUP BY m.provenance, d.status`,
    [tenantId, contactId],
  );
  expect(stored[0]?.provenance).toBe('LOCAL_CAPTURE');
  expect(stored[0]?.status).toBe('PENDING_REVIEW');
  expect(Number(stored[0]?.links)).toBe(1);
  const sends = await queryRows<{ count: string }>(`SELECT count(*)::text AS count FROM mailbox_send_attempts WHERE tenant_id = $1`, [tenantId]);
  expect(sends[0]?.count).toBe('0');
}

async function ingestWhatsApp(page: Page, stamp: string, tenantId: string, contactId: string): Promise<void> {
  const phoneId = `1555${stamp.slice(-10)}`;
  const connection = await call(page, 'whatsapp/connections/create', { displayName: `Local WhatsApp ${stamp}`, wabaId: phoneId });
  await call(page, 'whatsapp/phones/create', { connectionId: connection.id, providerPhoneId: phoneId, displayNumber: '+15550001111', displayName: 'Local line' });
  const body = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: phoneId }, messages: [{ from: '15551239999', id: `wamid.JOURNEY.${stamp}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'What is Field Kit?' } }] } }] }],
  });
  const signature = `sha256=${createHmac('sha256', whatsAppSecret).update(body).digest('hex')}`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const posted = await page.request.post(`${apiOrigin}/api/v1/webhooks/whatsapp`, {
      data: Buffer.from(body),
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
    });
    expect(posted.status(), await posted.text()).toBe(200);
  }
  await call(page, 'whatsapp/events/process', {});
  const conversations = await call(page, 'whatsapp/conversations/list', { query: '15551239999', page: 1, pageSize: 20 });
  const conversation = first(conversations, (row) => String(row.customerE164 ?? row.customer ?? '').includes('15551239999'));
  const draft = await call(page, 'whatsapp/drafts/prepare', { id: conversation.id });
  expect(draft.externalSend ?? false).toBe(false);
  const stored = await queryRows<{ origin: string; contact_id: string | null; status: string; messages: string; outbound: string }>(
    `SELECT m.origin, c.contact_id, d.status,
            count(DISTINCT m.id)::text AS messages,
            count(DISTINCT m.id) FILTER (WHERE m.direction = 'OUTBOUND')::text AS outbound
     FROM whatsapp_conversations c
     JOIN whatsapp_messages m ON m.tenant_id = c.tenant_id AND m.conversation_id = c.id
     JOIN whatsapp_drafts d ON d.tenant_id = c.tenant_id AND d.conversation_id = c.id
     WHERE c.tenant_id = $1 AND c.customer_e164 = $2
     GROUP BY m.origin, c.contact_id, d.status`,
    [tenantId, customerPhone],
  );
  expect(stored).toHaveLength(1);
  expect(['STUB_TESTED', 'LOCAL_CAPTURE']).toContain(stored[0]?.origin);
  expect(stored[0]?.contact_id).toBe(contactId);
  expect(stored[0]?.messages).toBe('1');
  expect(stored[0]?.outbound).toBe('0');
  expect(stored[0]?.status).not.toBe('SENT');
}

async function bookMeeting(owner: Page, reviewer: Page, stamp: string, linked: { leadId: string; contactId: string; accountId: string }): Promise<void> {
  const slot = nextBusinessSlot();
  await call(owner, 'calendar/connections/create', { provider: 'GOOGLE_CALENDAR', displayName: `Desk ${stamp}` });
  await call(owner, 'calendar/rules/save', {
    timeZone: 'Asia/Kolkata',
    workingHours: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMinute: 540, endMinute: 1020 })),
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    noticeMinutes: 0,
    horizonDays: 14,
  });
  const meetingType = await call(owner, 'calendar/meeting-types/create', {
    name: 'Product demonstration',
    durationMinutes: 30,
    locationType: 'PHONE_CALL',
    timeZone: 'Asia/Kolkata',
    approvalRequired: true,
  });
  await call(owner, 'calendar/proposals/create', {
    meetingTypeId: meetingType.id,
    fromDate: slot.day,
    throughDate: slot.day,
    title: 'Harbor demonstration',
    text: 'Internal proposal from saved working hours.',
    leadId: linked.leadId,
  });
  const hold = await call(owner, 'calendar/slot-holds/create', { meetingTypeId: meetingType.id, localStart: slot.localStart, timeZone: 'Asia/Kolkata' });
  const meeting = await call(owner, 'calendar/booking-requests/create', {
    holdId: hold.id,
    title: 'Harbor receiving walkthrough',
    agenda: 'Internal booking. No conference link.',
    leadId: linked.leadId,
    contactId: linked.contactId,
    accountId: linked.accountId,
  });
  let version = Number(meeting.version);
  await call(owner, 'calendar/meetings/submit', { meetingId: meeting.id, version });
  version += 1;
  await call(reviewer, 'calendar/approvals/decide', { meetingId: meeting.id, version });
  version += 1;
  await call(owner, 'calendar/meetings/confirm', { meetingId: meeting.id, version });
  await call(owner, 'calendar/outcomes/record', { meetingId: meeting.id, outcome: 'HELD', note: 'Completed inside SalesOS.' });
  const stored = await queryRows<{ state: string; lead_id: string; contact_id: string; provider_events: string }>(
    `SELECT m.state, m.lead_id, m.contact_id,
            count(l.id) FILTER (WHERE l.provider_event_id IS NOT NULL)::text AS provider_events
     FROM calendar_meetings m
     LEFT JOIN calendar_external_links l ON l.tenant_id = m.tenant_id AND l.meeting_id = m.id
     WHERE m.id = $1
     GROUP BY m.state, m.lead_id, m.contact_id`,
    [meeting.id],
  );
  expect(stored[0]?.state).toBe('COMPLETED');
  expect(stored[0]?.lead_id).toBe(linked.leadId);
  expect(stored[0]?.contact_id).toBe(linked.contactId);
  expect(stored[0]?.provider_events).toBe('0');
}

async function runWorkflow(page: Page, stamp: string, tenantId: string): Promise<void> {
  const product = await queryRows<{ id: string }>(`SELECT id FROM products WHERE tenant_id = $1 AND name = 'Field Kit'`, [tenantId]);
  const created = await call(page, 'workflows/drafts/create', { name: `Connected journey ${stamp}` });
  const draft = await call(page, 'workflows/drafts/get', { id: created.id });
  const graph = [
    step('knowledge', 'PRODUCT_KNOWLEDGE', 'product.knowledge.read', []),
    step('qualify', 'LEAD_QUALIFICATION', 'crm.lead.qualify', ['knowledge']),
    step('comply', 'COMPLIANCE_POLICY', 'compliance.review', ['qualify'], 'required'),
  ];
  const saved = await call(page, 'workflows/drafts/save', { id: created.id, revision: draft.revision, graphJson: JSON.stringify(graph), maxSteps: 4 });
  expect(saved.validation?.ok).toBe(true);
  await call(page, 'workflows/publish', { id: created.id });
  const started = await call(page, 'workflows/start', {
    definitionId: created.id,
    goal: 'Review published knowledge and qualify the connected lead',
    evidenceMode: 'LABELED_FIXTURE',
    productId: product[0]?.id,
    maxSteps: 4,
  });
  expect(started.state).not.toBe('COMPLETED');
  const steps = await queryRows<{ agent_type: string; state: string }>(
    `SELECT s.agent_type, s.state
     FROM agent_workflow_steps s
     JOIN agent_workflow_runs r ON r.tenant_id = s.tenant_id AND r.id = s.run_id
     WHERE r.id = $1`,
    [started.id],
  );
  const executed = new Set(steps.filter((row) => row.state === 'COMPLETED').map((row) => row.agent_type));
  expect(executed.size).toBeGreaterThanOrEqual(2);
  const artifacts = await queryRows<{ provenance: string; domain_type: string | null }>(
    `SELECT provenance, domain_type FROM agent_context_artifacts WHERE run_id = $1`,
    [started.id],
  );
  expect(artifacts.length).toBeGreaterThan(0);
  expect(artifacts.every((row) => row.provenance !== 'AUTHENTIC_PROVIDER_EVENT')).toBe(true);
  const version = await queryRows<{ version_id: string; published: Date | null }>(
    `SELECT r.version_id, v.published_at AS published
     FROM agent_workflow_runs r
     JOIN agent_workflow_versions v ON v.tenant_id = r.tenant_id AND v.id = r.version_id
     WHERE r.id = $1`,
    [started.id],
  );
  expect(version[0]?.published).toBeTruthy();
}

async function grantReviewer(organization: string, displayName: string): Promise<void> {
  const role = await queryRows<{ id: string; tenant_id: string; user_id: string }>(
    `WITH member AS (
       SELECT t.id AS tenant_id, u.id AS user_id
       FROM tenants t
       JOIN memberships m ON m.tenant_id = t.id AND m.status = 'ACTIVE'
       JOIN users u ON u.id = m.user_id
       WHERE t.name = $1 AND u.display_name = $2
     ), created AS (
       INSERT INTO roles (tenant_id, name, is_system)
       SELECT tenant_id, 'Journey reviewer', false FROM member
       ON CONFLICT (tenant_id, name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id, tenant_id
     )
     SELECT created.id, created.tenant_id, member.user_id FROM created, member`,
    [organization, displayName],
  );
  const row = role[0];
  if (!row) throw new Error('TEST PREREQUISITE: reviewer membership was not found');
  for (const permission of ['campaigns.review', 'calendar.bookings.review']) {
    await queryRows(`INSERT INTO role_permissions (tenant_id, role_id, permission) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [row.tenant_id, row.id, permission]);
  }
  await queryRows(`INSERT INTO membership_roles (tenant_id, user_id, role_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [row.tenant_id, row.user_id, row.id]);
}

function step(stepKey: string, agentType: string, tool: string, dependsOn: string[], approval = 'none'): Row {
  const sideEffect = tool.endsWith('.read') || tool === 'compliance.review' ? 'PURE_READ' : 'INTERNAL_PROPOSAL';
  return { stepKey, agentType, tool, dependsOn, approval, sideEffect, retries: 0, timeoutMs: 10000, onFailure: 'stop', condition: 'always' };
}

function nextBusinessSlot(): { day: string; localStart: string } {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 1);
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) date.setUTCDate(date.getUTCDate() + 1);
  const day = date.toISOString().slice(0, 10);
  return { day, localStart: `${day}T10:00` };
}

function sha(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

async function tenant(name: string): Promise<string> {
  const rows = await queryRows<{ id: string }>(`SELECT id FROM tenants WHERE name = $1`, [name]);
  if (!rows[0]) throw new Error(`Organization ${name} was not found`);
  return rows[0].id;
}