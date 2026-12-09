import { isValidTimeZone, zonedParts } from './campaigns';
import { neutralizeCsvFormula } from './crm';

export const ANALYTICS_DEFINITION_VERSION = 1;
export const ANALYTICS_RANGE_DAYS = 366;
export const ANALYTICS_SMALL_COHORT = 5;

export function breakdownGroupStatus(count: number, sampled: boolean): 'SMALL_COHORT' | 'PARTIAL' | 'ACTUAL' {
  if (count < ANALYTICS_SMALL_COHORT) return 'SMALL_COHORT';
  return sampled ? 'PARTIAL' : 'ACTUAL';
}
export const ANALYTICS_GRAINS = ['hour', 'day', 'week', 'month', 'quarter', 'year'] as const;
export type AnalyticsGrain = (typeof ANALYTICS_GRAINS)[number];

export const METRIC_STATUSES = ['ACTUAL', 'INTERNAL_ONLY', 'SIMULATED', 'STUB_TEST', 'LOCAL_CAPTURE', 'MODEL_GENERATED', 'DETERMINISTIC_FALLBACK', 'PROVIDER_VERIFIED', 'UNAVAILABLE', 'INSUFFICIENT_DATA', 'HISTORY_INCOMPLETE', 'UNKNOWN', 'FORECAST_ESTIMATE', 'SMALL_COHORT', 'PARTIAL', 'RECORDED_PROVIDER_CHARGE', 'ESTIMATED_MODEL_COST', 'LOCAL_UNMETERED_COST', 'UNKNOWN_COST'] as const;
export const ANALYTICS_BREAKDOWN_LIMIT = 5000;
export const REPORT_PAGE_SIZES = [10, 25, 50, 100] as const;
export const SCHEDULE_CADENCES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type MetricStatus = (typeof METRIC_STATUSES)[number];

export type MetricDefinition = {
  key: string;
  name: string;
  description: string;
  group: string;
  unit: 'count' | 'minor' | 'status';
  permission: string;
  source: string;
  exclusion: string;
};

export const METRIC_CATALOG: readonly MetricDefinition[] = [
  { key: 'crm.active_leads', name: 'Active CRM leads', description: 'Leads that are not archived.', group: 'CRM', unit: 'count', permission: 'analytics.overview.read', source: 'crm_leads', exclusion: 'Archived leads are excluded.' },
  { key: 'crm.qualified_leads', name: 'Qualified leads', description: 'Leads currently in QUALIFIED or SALES_ACCEPTED.', group: 'LEAD_QUALIFICATION', unit: 'count', permission: 'analytics.overview.read', source: 'crm_leads', exclusion: 'A score is not a paying customer.' },
  { key: 'crm.review_required', name: 'Leads needing review', description: 'Leads currently in REVIEW_REQUIRED.', group: 'LEAD_QUALIFICATION', unit: 'count', permission: 'analytics.overview.read', source: 'crm_leads', exclusion: 'Current population, not a historical entry count.' },
  { key: 'crm.new_leads', name: 'New leads', description: 'Leads created in the selected range.', group: 'CRM', unit: 'count', permission: 'analytics.overview.read', source: 'crm_leads', exclusion: 'The end instant is exclusive.' },
  { key: 'crm.suppressed', name: 'Suppressed leads', description: 'Active leads whose suppression state is SUPPRESSED.', group: 'LEAD_QUALIFICATION', unit: 'count', permission: 'analytics.leads.read', source: 'crm_leads', exclusion: 'Suppression is not a failed conversion.' },
  { key: 'crm.human_owned', name: 'Human-owned leads', description: 'Active leads whose eligibility is HUMAN_OWNED.', group: 'LEAD_QUALIFICATION', unit: 'count', permission: 'analytics.leads.read', source: 'crm_leads', exclusion: 'Human ownership is not a lost lead.' },
  { key: 'campaign.total', name: 'Campaigns', description: 'Campaign records in the tenant.', group: 'CAMPAIGN_PREPARATION', unit: 'count', permission: 'analytics.overview.read', source: 'campaigns', exclusion: 'Preparation is not delivery.' },
  { key: 'campaign.simulations', name: 'Completed simulations', description: 'Campaigns in COMPLETED_SIMULATION.', group: 'CAMPAIGN_PREPARATION', unit: 'count', permission: 'analytics.campaigns.read', source: 'campaigns', exclusion: 'A simulation is not a sent campaign.' },
  { key: 'campaign.drafts', name: 'Draft campaigns', description: 'Campaigns currently in DRAFT.', group: 'CAMPAIGN_PREPARATION', unit: 'count', permission: 'analytics.campaigns.read', source: 'campaigns', exclusion: 'A draft campaign is not live.' },
  { key: 'campaign.approved', name: 'Approved campaigns', description: 'Campaigns currently in APPROVED.', group: 'CAMPAIGN_PREPARATION', unit: 'count', permission: 'analytics.campaigns.read', source: 'campaigns', exclusion: 'Approval does not authorize delivery.' },
  { key: 'campaign.draft_rows', name: 'Campaign drafts', description: 'Prepared campaign draft rows.', group: 'CAMPAIGN_PREPARATION', unit: 'count', permission: 'analytics.campaigns.read', source: 'campaign_drafts', exclusion: 'A prepared draft is not a sent email.' },
  { key: 'campaign.delivery', name: 'Live campaign delivery', description: 'External campaign delivery.', group: 'CAMPAIGN_PREPARATION', unit: 'status', permission: 'analytics.campaigns.read', source: 'campaigns', exclusion: 'Live delivery stays unauthorized.' },
  { key: 'email.drafts', name: 'Mailbox drafts', description: 'Draft rows. They are not sent messages.', group: 'COMMUNICATION', unit: 'count', permission: 'analytics.communications.read', source: 'mailbox_drafts', exclusion: 'Draft status is not delivery.' },
  { key: 'email.local_capture', name: 'Capture-only mail', description: 'Inbound messages classified as local capture.', group: 'COMMUNICATION', unit: 'count', permission: 'analytics.communications.read', source: 'mailbox_messages', exclusion: 'Not counted as provider-verified engagement.' },
  { key: 'email.stub', name: 'Stub mail', description: 'Inbound messages classified as stub or fixture.', group: 'COMMUNICATION', unit: 'count', permission: 'analytics.communications.read', source: 'mailbox_messages', exclusion: 'Excluded from genuine engagement.' },
  { key: 'email.provider_verified', name: 'Provider-verified mail', description: 'Inbound messages with provider-verified provenance.', group: 'COMMUNICATION', unit: 'count', permission: 'analytics.communications.read', source: 'mailbox_messages', exclusion: 'Other origins stay in their own counts.' },
  { key: 'email.sent', name: 'Provider-accepted email', description: 'Accepted provider sends. Unavailable without acceptance evidence.', group: 'COMMUNICATION', unit: 'status', permission: 'analytics.communications.read', source: 'mailbox_send_attempts', exclusion: 'Attempt rows are not acceptance.' },
  { key: 'whatsapp.drafts', name: 'WhatsApp drafts', description: 'Draft rows awaiting review or stored locally.', group: 'COMMUNICATION', unit: 'count', permission: 'analytics.communications.read', source: 'whatsapp_drafts', exclusion: 'A draft is not a customer reply.' },
  { key: 'whatsapp.stub', name: 'WhatsApp fixtures', description: 'Messages whose origin is stub or fixture.', group: 'COMMUNICATION', unit: 'count', permission: 'analytics.communications.read', source: 'whatsapp_messages', exclusion: 'Excluded from genuine customer activity.' },
  { key: 'whatsapp.provider_verified', name: 'Provider WhatsApp events', description: 'Messages with provider-verified origin.', group: 'COMMUNICATION', unit: 'count', permission: 'analytics.communications.read', source: 'whatsapp_messages', exclusion: 'Fixtures are not included.' },
  { key: 'meetings.internal', name: 'Internal meetings', description: 'Meetings stored as internal bookings.', group: 'MEETINGS', unit: 'count', permission: 'analytics.meetings.read', source: 'calendar_meetings', exclusion: 'An internal booking is not an external confirmation.' },
  { key: 'meetings.held', name: 'Meetings held', description: 'Outcome rows recorded as HELD by an authorized actor.', group: 'MEETINGS', unit: 'count', permission: 'analytics.meetings.read', source: 'calendar_outcomes', exclusion: 'A proposal is not a held meeting.' },
  { key: 'meetings.external', name: 'External calendar confirmations', description: 'Provider event confirmations.', group: 'MEETINGS', unit: 'status', permission: 'analytics.meetings.read', source: 'calendar_external_links', exclusion: 'Unavailable until a provider event id exists.' },
  { key: 'meetings.no_show', name: 'Recorded no-shows', description: 'Outcome rows recorded as NO_SHOW.', group: 'MEETINGS', unit: 'count', permission: 'analytics.meetings.read', source: 'calendar_outcomes', exclusion: 'A missing outcome is not a no-show.' },
  { key: 'agents.completed', name: 'Completed workflows', description: 'Runs in COMPLETED. Waiting states are separate.', group: 'AI_AGENTS', unit: 'count', permission: 'analytics.overview.read', source: 'agent_workflow_runs', exclusion: 'WAITING_APPROVAL is not completion.' },
  { key: 'agents.failed', name: 'Failed workflows', description: 'Runs in FAILED.', group: 'AI_AGENTS', unit: 'count', permission: 'analytics.overview.read', source: 'agent_workflow_runs', exclusion: 'WAITING_EXTERNAL_EVIDENCE is not a failure.' },
  { key: 'agents.waiting_approval', name: 'Workflows waiting for approval', description: 'Runs in WAITING_APPROVAL.', group: 'AI_AGENTS', unit: 'count', permission: 'analytics.agents.read', source: 'agent_workflow_runs', exclusion: 'Waiting is not completion or failure.' },
  { key: 'agents.waiting_evidence', name: 'Workflows waiting for evidence', description: 'Runs in WAITING_EXTERNAL_EVIDENCE.', group: 'AI_AGENTS', unit: 'count', permission: 'analytics.agents.read', source: 'agent_workflow_runs', exclusion: 'Waiting for evidence is not an external completion.' },
  { key: 'agents.handoffs', name: 'Open human handoffs', description: 'Handoff requests still OPEN.', group: 'AI_AGENTS', unit: 'count', permission: 'analytics.agents.read', source: 'agent_handoff_requests', exclusion: 'A handoff is not a completed workflow.' },
  { key: 'usage.calls', name: 'Model calls', description: 'Usage rows that are not retry duplicates.', group: 'AI_USAGE', unit: 'count', permission: 'analytics.usage.read', source: 'llm_usage', exclusion: 'Rows with retry_count above zero are not charged again.' },
  { key: 'usage.estimated_cost', name: 'Estimated model cost', description: 'Stored cost for non-local providers. Local inference stays unmetered.', group: 'AI_USAGE', unit: 'minor', permission: 'analytics.usage.read', source: 'llm_usage', exclusion: 'A local cost of zero is not an infrastructure cost.' },
  { key: 'usage.local_unmetered', name: 'Local unmetered model calls', description: 'Local or Ollama calls. Their stored zero is not a measured cost.', group: 'AI_USAGE', unit: 'status', permission: 'analytics.usage.read', source: 'llm_usage', exclusion: 'Excluded from estimated and recorded charges.' },
  { key: 'revenue.pipeline', name: 'Pipeline value', description: 'Open opportunity amounts by currency.', group: 'REVENUE', unit: 'minor', permission: 'analytics.revenue.read', source: 'sales_opportunities', exclusion: 'Empty pipeline is insufficient data, not zero revenue.' },
  { key: 'revenue.forecast', name: 'Forecast estimate', description: 'Amount times the recorded probability, by currency.', group: 'REVENUE', unit: 'minor', permission: 'analytics.revenue.read', source: 'sales_opportunities', exclusion: 'A forecast is not money received.' },
  { key: 'revenue.won', name: 'Closed-won value', description: 'Won opportunity amounts by currency.', group: 'REVENUE', unit: 'minor', permission: 'analytics.revenue.read', source: 'sales_opportunities', exclusion: 'Won is not recognized revenue.' },
  { key: 'revenue.recognized', name: 'Recognized revenue', description: 'Revenue recognition requires financial source records that do not exist.', group: 'REVENUE', unit: 'status', permission: 'analytics.revenue.read', source: 'none', exclusion: 'Not inferred from a won deal.' },
  { key: 'quality.missing_consent', name: 'Unknown consent', description: 'Leads whose eligibility is CONSENT_UNKNOWN.', group: 'DATA_QUALITY', unit: 'count', permission: 'analytics.data_quality.read', source: 'crm_leads', exclusion: 'Unknown is not eligible.' },
  { key: 'quality.unrated', name: 'Unrated leads', description: 'Active leads whose grade is still UNRATED.', group: 'DATA_QUALITY', unit: 'count', permission: 'analytics.data_quality.read', source: 'crm_leads', exclusion: 'Unrated is not a failing score.' },
  { key: 'quality.missing_industry', name: 'Missing industry', description: 'Active leads whose account has no industry.', group: 'DATA_QUALITY', unit: 'count', permission: 'analytics.data_quality.read', source: 'crm_accounts', exclusion: 'A blank industry is not filled in.' },
  { key: 'quality.missing_geography', name: 'Missing geography', description: 'Active leads whose account has no country.', group: 'DATA_QUALITY', unit: 'count', permission: 'analytics.data_quality.read', source: 'crm_accounts', exclusion: 'A blank country is not inferred.' },
  { key: 'quality.missing_company_size', name: 'Missing company size', description: 'Active leads whose account has no size range.', group: 'DATA_QUALITY', unit: 'count', permission: 'analytics.data_quality.read', source: 'crm_accounts', exclusion: 'Employee estimates are not invented.' },
  { key: 'quality.missing_contact_verification', name: 'Missing contact verification', description: 'Active leads with no contact or an unknown verification status.', group: 'DATA_QUALITY', unit: 'count', permission: 'analytics.data_quality.read', source: 'crm_contacts', exclusion: 'Unknown verification is not verified.' },
  { key: 'quality.missing_icp', name: 'Missing ICP', description: 'Active leads with no ICP name.', group: 'DATA_QUALITY', unit: 'count', permission: 'analytics.data_quality.read', source: 'crm_leads', exclusion: 'A missing ICP is not a match.' },
  { key: 'quality.stale_qualification', name: 'Stale qualification', description: 'Active leads researched more than 90 days ago.', group: 'DATA_QUALITY', unit: 'count', permission: 'analytics.data_quality.read', source: 'crm_leads', exclusion: 'A missing research time is not called stale.' },
  { key: 'quality.missing_citations', name: 'Drafts without citations', description: 'Campaign draft versions whose citation list is empty.', group: 'DATA_QUALITY', unit: 'status', permission: 'analytics.data_quality.read', source: 'campaign_draft_versions', exclusion: 'No draft version means there is nothing to inspect.' },
  { key: 'quality.failed_runs', name: 'Failed aggregation runs', description: 'Aggregation runs stored as FAILED.', group: 'DATA_QUALITY', unit: 'count', permission: 'analytics.data_quality.read', source: 'analytics_aggregation_runs', exclusion: 'A waiting run is not a failure.' },
  { key: 'quality.provider_unconfigured', name: 'Provider connections', description: 'Stored mailbox or calendar connections that are not provider-verified.', group: 'DATA_QUALITY', unit: 'status', permission: 'analytics.data_quality.read', source: 'mailbox_connections', exclusion: 'No connection row is unavailable, not zero.' },
  { key: 'quality.incomplete_opportunity', name: 'Incomplete opportunities', description: 'Opportunities missing an account or an expected close date.', group: 'DATA_QUALITY', unit: 'status', permission: 'analytics.data_quality.read', source: 'sales_opportunities', exclusion: 'No opportunity is insufficient data.' },
  { key: 'quality.unknown_attribution', name: 'Unknown attribution', description: 'Opportunities with no confirmed attribution link.', group: 'DATA_QUALITY', unit: 'status', permission: 'analytics.data_quality.read', source: 'sales_attribution_links', exclusion: 'Time proximity is not attribution.' },
  { key: 'quality.missing_currency', name: 'Missing currency', description: 'Opportunity rows without a currency.', group: 'DATA_QUALITY', unit: 'status', permission: 'analytics.data_quality.read', source: 'sales_opportunities', exclusion: 'The table requires a currency, so a missing one cannot be observed.' },
];

const catalogIndex = new Map(METRIC_CATALOG.map((metric) => [metric.key, metric]));

export function metricDefinition(key: string): MetricDefinition | undefined {
  return catalogIndex.get(key);
}

export type ReportDefinition = {
  metrics: string[];
  from: string;
  to: string;
  timeZone: string;
  grain: AnalyticsGrain;
  groupBy: 'stage' | 'source' | 'currency' | 'agent' | null;
};

export function validateReportDefinition(input: ReportDefinition): string | null {
  if (!Array.isArray(input.metrics) || input.metrics.length < 1 || input.metrics.length > 12) return 'METRIC_LIMIT';
  if (new Set(input.metrics).size !== input.metrics.length) return 'DUPLICATE_METRIC';
  if (input.metrics.some((key) => !catalogIndex.has(key))) return 'UNKNOWN_METRIC';
  if (!isValidTimeZone(input.timeZone)) return 'TIME_ZONE';
  if (!ANALYTICS_GRAINS.includes(input.grain)) return 'GRAIN';
  if (input.groupBy && !['stage', 'source', 'currency', 'agent'].includes(input.groupBy)) return 'GROUP';
  const bounds = rangeBounds(input.from, input.to, input.timeZone);
  if (!bounds) return 'RANGE';
  return null;
}

export function rangeBounds(from: string, to: string, timeZone: string): { start: Date; end: Date } | null {
  const start = zonedMidnight(from, timeZone);
  const end = zonedMidnight(to, timeZone);
  if (!start || !end || end.getTime() <= start.getTime()) return null;
  if (end.getTime() - start.getTime() > ANALYTICS_RANGE_DAYS * 24 * 60 * 60 * 1000) return null;
  return { start, end };
}

export function zonedMidnight(day: string, timeZone: string): Date | null {
  return zonedLocal(day, 0, timeZone);
}

export function zonedLocal(day: string, hour: number, timeZone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match || !isValidTimeZone(timeZone) || hour < 0 || hour > 23) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  let guess = Date.UTC(year, month - 1, date, hour);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const parts = zonedParts(new Date(guess), timeZone);
    if (!parts) return null;
    const observed = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    guess += Date.UTC(year, month - 1, date, hour) - observed;
  }
  const check = zonedParts(new Date(guess), timeZone);
  if (!check || check.year !== year || check.month !== month || check.day !== date || check.hour !== hour || check.minute !== 0) return null;
  return new Date(guess);
}

export function nextScheduleInstant(input: { cadence: (typeof SCHEDULE_CADENCES)[number]; timeZone: string; localHour: number; weekday: number | null; monthDay: number | null; after: Date }): Date | null {
  if (!isValidTimeZone(input.timeZone) || input.localHour < 0 || input.localHour > 23) return null;
  if (input.cadence === 'WEEKLY' && (input.weekday === null || input.weekday < 0 || input.weekday > 6)) return null;
  if (input.cadence === 'MONTHLY' && (input.monthDay === null || input.monthDay < 1 || input.monthDay > 31)) return null;
  const start = zonedParts(input.after, input.timeZone);
  if (!start) return null;
  let day = isoDay(start);
  for (let step = 0; step < 400; step += 1) {
    const midnight = zonedMidnight(day, input.timeZone);
    const parts = midnight ? zonedParts(midnight, input.timeZone) : null;
    if (!parts) return null;
    const targetDay = input.cadence === 'MONTHLY' ? clampMonthDay(parts.year, parts.month, input.monthDay ?? parts.day, input.timeZone) : parts.day;
    const matches = input.cadence === 'DAILY' || (input.cadence === 'WEEKLY' && parts.weekday === input.weekday) || (input.cadence === 'MONTHLY' && parts.day === targetDay);
    if (matches) {
      const instant = zonedLocal(day, input.localHour, input.timeZone);
      if (instant && instant.getTime() > input.after.getTime()) return instant;
    }
    const next = addCivilDay(day, input.timeZone);
    if (!next) return null;
    day = next;
  }
  return null;
}

export function reportPage(page: number, pageSize: number): { page: number; pageSize: number; skip: number } | null {
  if (!Number.isInteger(page) || page < 1 || page > 10000) return null;
  if (!REPORT_PAGE_SIZES.includes(pageSize as (typeof REPORT_PAGE_SIZES)[number])) return null;
  return { page, pageSize, skip: (page - 1) * pageSize };
}

export function bucketStart(instant: Date, grain: AnalyticsGrain, timeZone: string): string | null {
  const parts = zonedParts(instant, timeZone);
  if (!parts) return null;
  if (grain === 'hour') return `${isoDay(parts)}T${String(parts.hour).padStart(2, '0')}:00`;
  if (grain === 'day') return isoDay(parts);
  if (grain === 'week') {
    const midnight = zonedMidnight(isoDay(parts), timeZone);
    if (!midnight) return null;
    const start = new Date(midnight.getTime() - parts.weekday * 24 * 60 * 60 * 1000);
    const week = zonedParts(start, timeZone);
    return week ? isoDay(week) : null;
  }
  if (grain === 'month') return `${parts.year}-${String(parts.month).padStart(2, '0')}-01`;
  if (grain === 'quarter') return `${parts.year}-${String(Math.floor((parts.month - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
  return `${parts.year}-01-01`;
}

export function analyticsCsv(rows: Array<Record<string, string>>): string {
  const headers = ['metric', 'status', 'value', 'classification', 'included', 'excluded', 'note'];
  const lines = [headers.join(',')];
  for (const row of rows.slice(0, 500)) {
    lines.push(headers.map((header) => csvCell(row[header] ?? '')).join(','));
  }
  return `${lines.join('\n')}\n`;
}

function csvCell(value: string): string {
  const safe = neutralizeCsvFormula(value).replaceAll('"', '""');
  return `"${safe}"`;
}

function isoDay(parts: { year: number; month: number; day: number }): string {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function addCivilDay(day: string, timeZone: string): string | null {
  const midnight = zonedMidnight(day, timeZone);
  if (!midnight) return null;
  let probe = new Date(midnight.getTime() + 20 * 60 * 60 * 1000);
  for (let step = 0; step < 16; step += 1) {
    const parts = zonedParts(probe, timeZone);
    if (!parts) return null;
    const next = isoDay(parts);
    if (next !== day) return next;
    probe = new Date(probe.getTime() + 60 * 60 * 1000);
  }
  return null;
}

function clampMonthDay(year: number, month: number, monthDay: number, timeZone: string): number {
  for (let day = Math.min(monthDay, 31); day >= 28; day -= 1) {
    const label = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (zonedMidnight(label, timeZone)) return day;
  }
  return 28;
}

export function forecastMinor(amountMinor: number, probabilityBps: number): number {
  if (amountMinor < 0 || probabilityBps < 0 || probabilityBps > 10000) return 0;
  return Number((BigInt(amountMinor) * BigInt(probabilityBps)) / 10000n);
}
