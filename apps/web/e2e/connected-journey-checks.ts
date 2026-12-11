import { expect, type Page } from '@playwright/test';
import { call, first, itemsOf } from './connected-journey-http';
import { queryRows } from './support';

export async function assertTrial(tenantId: string): Promise<void> {
  const rows = await queryRows<{ plan_code: string; status: string; created_at: Date; trial_ends_at: Date; entitlements: unknown; crm_lead_limit: number }>(
    `SELECT plan_code, status, created_at, trial_ends_at, entitlements, crm_lead_limit FROM subscriptions WHERE tenant_id = $1`,
    [tenantId],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]?.plan_code).toBe('FREE_TRIAL');
  expect(rows[0]?.status).toBe('TRIALING');
  expect(rows[0]?.crm_lead_limit).toBeGreaterThan(0);
  const span = new Date(rows[0]!.trial_ends_at).getTime() - new Date(rows[0]!.created_at).getTime();
  expect(Math.abs(span - 14 * 24 * 60 * 60 * 1000)).toBeLessThan(5 * 60 * 1000);
  expect(JSON.stringify(rows[0]?.entitlements)).toContain('crm.leads');
}

export async function assertConsent(tenantId: string): Promise<void> {
  const rows = await queryRows<{ consent_state: string; source: string; action: string; actor_id: string | null; created_at: Date }>(
    `SELECT c.consent_state, c.source, a.action, a.actor_id, a.created_at
     FROM crm_contacts c
     JOIN audit_events a ON a.tenant_id = c.tenant_id AND a.entity_id = c.id::text AND a.action = 'crm.contact.consent.record'
     WHERE c.tenant_id = $1 AND c.name = 'Ada North'`,
    [tenantId],
  );
  expect(rows[0]?.consent_state).toBe('KNOWN');
  expect(rows[0]?.source).toBe('FICTIONAL_LOCAL');
  expect(rows[0]?.actor_id).toBeTruthy();
  expect(rows[0]?.created_at).toBeTruthy();
}

export async function assertAudience(tenantId: string): Promise<{ leadId: string; contactId: string; accountId: string }> {
  const members = await queryRows<{ lead_id: string; contact_id: string; decision: string; account_id: string; country: string }>(
    `SELECT m.lead_id, m.contact_id, m.decision, l.account_id, a.country
     FROM audience_members m
     JOIN crm_leads l ON l.tenant_id = m.tenant_id AND l.id = m.lead_id
     JOIN crm_accounts a ON a.tenant_id = l.tenant_id AND a.id = l.account_id
     JOIN audience_segment_versions v ON v.tenant_id = m.tenant_id AND v.id = m.segment_version_id
     JOIN audience_segments s ON s.tenant_id = v.tenant_id AND s.id = v.segment_id AND s.kind = 'SNAPSHOT'
     WHERE m.tenant_id = $1`,
    [tenantId],
  );
  const eligible = members.filter((row) => row.decision === 'ELIGIBLE_FOR_PREPARATION');
  expect(eligible).toHaveLength(1);
  expect(eligible[0]?.country).toBe('US');
  expect(members.some((row) => row.country === 'IN')).toBe(false);
  return { leadId: String(eligible[0]?.lead_id), contactId: String(eligible[0]?.contact_id), accountId: String(eligible[0]?.account_id) };
}

export async function assertUsage(page: Page, tenantId: string, leadId: string): Promise<void> {
  const rows = await queryRows<{ source_event_id: string; state: string; amount: number; dimension: string }>(
    `SELECT source_event_id, state, amount, dimension FROM usage_meter_entries WHERE tenant_id = $1 AND dimension = 'crm.leads'`,
    [tenantId],
  );
  const leadRow = rows.filter((row) => row.source_event_id === leadId);
  expect(leadRow).toHaveLength(1);
  expect(leadRow[0]?.state).toBe('COMPLETED');
  expect(leadRow[0]?.amount).toBe(1);
  const visible = await call(page, 'enterprise/usage');
  const listed = Array.isArray(visible) ? visible : itemsOf(visible);
  expect(listed.some((row) => row.sourceEventId === leadId && row.state === 'COMPLETED' && row.dimension === 'crm.leads')).toBe(true);
}

export async function assertAudits(tenantId: string): Promise<void> {
  const rows = await queryRows<{ action: string; actor_id: string | null; created_at: Date }>(
    `SELECT action, actor_id, created_at FROM audit_events WHERE tenant_id = $1`,
    [tenantId],
  );
  for (const action of ['crm.contact.consent.record', 'crm.lead.override', 'knowledge.approve', 'product_version.published', 'membership.role_change']) {
    const match = rows.find((row) => row.action === action);
    expect(match?.actor_id, action).toBeTruthy();
    expect(match?.created_at, action).toBeTruthy();
  }
  const approval = rows.find((row) => row.action.includes('campaign') && row.action.toLowerCase().includes('approv'));
  expect(approval?.actor_id).toBeTruthy();
}

export async function assertAnalytics(page: Page, stamp: string, tenantId: string): Promise<void> {
  const range = { from: '2026-12-01', to: '2026-12-31', timeZone: 'Asia/Kolkata' };
  const views = await Promise.all([
    call(page, 'analytics/overview', range),
    call(page, 'analytics/campaigns', range),
    call(page, 'analytics/email', range),
    call(page, 'analytics/meetings', range),
    call(page, 'analytics/agents', range),
    call(page, 'analytics/revenue', range),
  ]);
  const metrics = views.flatMap((view) => (view.metrics ?? []) as Array<{ key: string; value: string | null; status: string }>);
  const currencies = views.flatMap((view) => (view.currencies ?? []) as Array<{ currency: string; pipelineMinor: string }>);
  const value = (key: string) => metrics.find((row) => row.key === key);
  const counts = await queryRows<Record<string, string>>(
    `SELECT
       (SELECT count(*) FROM crm_leads WHERE tenant_id = $1 AND archived_at IS NULL)::text AS active_leads,
       (SELECT count(*) FROM crm_leads WHERE tenant_id = $1 AND archived_at IS NULL AND stage IN ('QUALIFIED', 'SALES_ACCEPTED'))::text AS qualified_leads,
       (SELECT count(*) FROM campaigns WHERE tenant_id = $1)::text AS campaigns,
       (SELECT count(*) FROM campaign_drafts WHERE tenant_id = $1)::text AS drafts,
       (SELECT count(*) FROM campaigns WHERE tenant_id = $1 AND state = 'COMPLETED_SIMULATION')::text AS simulations,
       (SELECT count(*) FROM mailbox_drafts WHERE tenant_id = $1)::text AS mailbox_drafts,
       (SELECT count(*) FROM whatsapp_drafts WHERE tenant_id = $1)::text AS whatsapp_drafts,
       (SELECT count(*) FROM calendar_meetings WHERE tenant_id = $1)::text AS meetings,
       (SELECT count(*) FROM agent_workflow_runs WHERE tenant_id = $1)::text AS workflows,
       (SELECT coalesce(sum(amount_minor), 0) FROM sales_opportunities WHERE tenant_id = $1 AND currency = 'USD')::text AS pipeline,
       (SELECT count(*) FROM usage_meter_entries WHERE tenant_id = $1 AND dimension = 'crm.leads' AND state = 'COMPLETED')::text AS usage`,
    [tenantId],
  );
  const source = counts[0] ?? {};
  expect(value('crm.active_leads')?.value).toBe(source.active_leads);
  expect(value('crm.qualified_leads')?.value).toBe(source.qualified_leads);
  expect(value('campaign.total')?.value).toBe(source.campaigns);
  expect(value('campaign.draft_rows')?.value).toBe(source.drafts);
  expect(value('campaign.simulations')?.value).toBe(source.simulations);
  expect(value('email.drafts')?.value).toBe(source.mailbox_drafts);
  expect(value('whatsapp.drafts')?.value).toBe(source.whatsapp_drafts);
  expect(value('meetings.internal')?.value).toBe(source.meetings);
  expect(value('campaign.delivery')?.status).toBe('UNAVAILABLE');
  expect(value('revenue.recognized')?.status).toBe('UNAVAILABLE');
  expect(value('meetings.external')?.status).toBe('UNAVAILABLE');
  expect(String(currencies.find((row) => row.currency === 'USD')?.pipelineMinor)).toBe(source.pipeline);
  expect(Number(source.usage)).toBeGreaterThan(0);
  expect(Number(source.workflows)).toBeGreaterThan(0);
  const reports = await call(page, 'analytics/reports', { page: 1, pageSize: 25 });
  const report = first(reports, (row) => row.name === `Weekly ${stamp}`);
  const ran = await call(page, 'analytics/reports/run', { reportId: report.id });
  expect(ran.metrics?.length ?? ran.runId).toBeTruthy();
  const exported = await call(page, 'analytics/exports', { reportId: report.id, idempotencyKey: `connected-${stamp}` });
  expect(exported.body).toContain('crm.active_leads');
  expect(exported.body).not.toContain('ada@harbor.example');
  expect(exported.body).not.toContain('warehouse receiving window');
  expect(exported.body).not.toMatch(/,"=/);
  const persisted = await queryRows<{ count: string }>(
    `SELECT count(*)::text AS count FROM analytics_report_runs WHERE tenant_id = $1 AND report_id = $2`,
    [tenantId, report.id],
  );
  expect(Number(persisted[0]?.count)).toBeGreaterThan(0);
}

export async function assertGraph(tenantId: string, linked: { leadId: string; contactId: string }): Promise<void> {
  const catalog = await queryRows<{ published: string; knowledge: string }>(
    `SELECT count(DISTINCT v.id)::text AS published, count(DISTINCT d.id)::text AS knowledge
     FROM products p
     JOIN product_versions v ON v.tenant_id = p.tenant_id AND v.product_id = p.id AND v.status = 'PUBLISHED'
     JOIN knowledge_documents d ON d.tenant_id = p.tenant_id AND d.product_id = p.id AND d.status = 'APPROVED'
     WHERE p.tenant_id = $1 AND p.name = 'Field Kit'`,
    [tenantId],
  );
  expect(Number(catalog[0]?.published)).toBeGreaterThan(0);
  expect(Number(catalog[0]?.knowledge)).toBeGreaterThan(0);
  const chain = await queryRows<{ qualifications: string }>(
    `SELECT count(q.id)::text AS qualifications
     FROM crm_leads l
     JOIN crm_contacts c ON c.tenant_id = l.tenant_id AND c.id = l.contact_id
     JOIN crm_qualifications q ON q.tenant_id = l.tenant_id AND q.lead_id = l.id
     WHERE l.tenant_id = $1 AND l.id = $2 AND c.id = $3`,
    [tenantId, linked.leadId, linked.contactId],
  );
  expect(Number(chain[0]?.qualifications)).toBeGreaterThan(0);
}
