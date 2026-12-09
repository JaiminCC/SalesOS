import type { Prisma } from '@prisma/client';
import { ANALYTICS_BREAKDOWN_LIMIT, ANALYTICS_DEFINITION_VERSION, METRIC_CATALOG, breakdownGroupStatus, forecastMinor, type MetricStatus } from '@salesos/shared';
import { readLeadDimensions } from './analytics-dimensions';

export type MetricRow = {
  key: string;
  version: number;
  status: MetricStatus;
  value: string | null;
  unit: string;
  included: number;
  excluded: number;
  classification: string;
  note: string;
};

export type AnalyticsBundle = {
  version: number;
  metrics: MetricRow[];
  funnel: Array<{ stage: string; population: number; entries: number }>;
  conversion: { status: MetricStatus; numerator: number | null; denominator: number | null; note: string };
  groups: Array<{ dimension: string; key: string; count: number; status: MetricStatus }>;
  currencies: Array<{ currency: string; pipelineMinor: string; forecastMinor: string; wonMinor: string }>;
  limitations: string[];
};

type Client = Prisma.TransactionClient;

export async function readAnalytics(tx: Client, start: Date, end: Date, breakdownLimit = ANALYTICS_BREAKDOWN_LIMIT): Promise<AnalyticsBundle> {
  const created = { gte: start, lt: end };
  const activeWhere = { archivedAt: null, stage: { not: 'ARCHIVED' } };
  const [active, qualified, review, createdLeads, suppressed, humanOwned, unknownConsent] = await Promise.all([
    tx.crmLead.count({ where: activeWhere }),
    tx.crmLead.count({ where: { ...activeWhere, stage: { in: ['QUALIFIED', 'SALES_ACCEPTED'] } } }),
    tx.crmLead.count({ where: { ...activeWhere, stage: 'REVIEW_REQUIRED' } }),
    tx.crmLead.count({ where: { createdAt: created } }),
    tx.crmLead.count({ where: { ...activeWhere, suppressionState: 'SUPPRESSED' } }),
    tx.crmLead.count({ where: { ...activeWhere, eligibilityState: 'HUMAN_OWNED' } }),
    tx.crmLead.count({ where: { ...activeWhere, eligibilityState: 'CONSENT_UNKNOWN' } }),
  ]);
  const stages = await tx.crmLead.groupBy({ by: ['stage'], where: activeWhere, _count: { _all: true } });
  const sources = await tx.crmLead.groupBy({ by: ['sourceType'], where: { ...activeWhere, createdAt: created }, _count: { _all: true } });
  const history = await tx.crmStageHistory.groupBy({ by: ['toStage'], where: { createdAt: created }, _count: { _all: true } });
  const cohort = await tx.crmLead.findMany({ where: { createdAt: created }, select: { id: true } });
  const cohortIds = cohort.map((lead) => lead.id);
  const withHistory = cohortIds.length === 0 ? 0 : await tx.crmStageHistory.findMany({ where: { leadId: { in: cohortIds } }, select: { leadId: true }, distinct: ['leadId'] }).then((rows) => rows.length);
  const campaigns = await tx.campaign.groupBy({ by: ['state'], _count: { _all: true } });
  const campaignCount = campaigns.reduce((sum, row) => sum + row._count._all, 0);
  const simulations = campaigns.find((row) => row.state === 'COMPLETED_SIMULATION')?._count._all ?? 0;
  const draftCampaigns = campaigns.find((row) => row.state === 'DRAFT')?._count._all ?? 0;
  const approvedCampaigns = campaigns.find((row) => row.state === 'APPROVED')?._count._all ?? 0;
  const campaignDrafts = await tx.campaignDraft.count({ where: { createdAt: created } });
  const grades = await tx.crmLead.groupBy({ by: ['grade'], where: activeWhere, _count: { _all: true } });
  const unrated = grades.find((row) => row.grade === 'UNRATED')?._count._all ?? 0;
  const emailDrafts = await tx.mailboxDraft.count({ where: { createdAt: created } });
  const mail = await tx.mailboxMessage.groupBy({ by: ['provenance'], where: { direction: 'INBOUND', receivedAt: created }, _count: { _all: true } });
  const mailCounts = fold(mail.map((row) => ({ key: messageClass(row.provenance), count: row._count._all })));
  const attempts = await tx.mailboxSendAttempt.count({ where: { createdAt: created } });
  const accepted = await tx.mailboxSendAttempt.count({ where: { createdAt: created, acceptanceState: { in: ['ACCEPTED', 'PROVIDER_ACCEPTED'] } } });
  const whatsappDrafts = await tx.whatsappDraft.count({ where: { createdAt: created } });
  const whatsapp = await tx.whatsappMessage.groupBy({ by: ['origin'], where: { providerTimestamp: created }, _count: { _all: true } });
  const whatsappCounts = fold(whatsapp.map((row) => ({ key: messageClass(row.origin), count: row._count._all })));
  const meetings = await tx.calendarMeeting.count();
  const held = await tx.calendarOutcome.count({ where: { outcome: 'HELD' } });
  const noShow = await tx.calendarOutcome.count({ where: { outcome: 'NO_SHOW' } });
  const externalLinks = await tx.calendarExternalLink.count({ where: { providerEventId: { not: null } } });
  const runs = await tx.agentWorkflowRun.groupBy({ by: ['state'], _count: { _all: true } });
  const handoffs = await tx.agentHandoffRequest.count({ where: { status: 'OPEN' } });
  const usage = await tx.llmUsage.findMany({ where: { createdAt: created, retryCount: 0 }, select: { provider: true, costMinor: true, currency: true, usageSource: true } });
  const opportunities = await tx.salesOpportunity.findMany({ select: { id: true, stage: true, currency: true, amountMinor: true, probabilityBps: true, accountId: true, expectedClose: true } });
  const localUsage = usage.filter((row) => row.provider.toLowerCase() === 'ollama' || row.usageSource === 'local');
  const recorded = usage.filter((row) => row.usageSource === 'provider' && row.costMinor > 0 && !localUsage.includes(row));
  const estimated = usage.filter((row) => row.usageSource === 'estimated' && !localUsage.includes(row));
  const dimensions = await readLeadDimensions(tx, activeWhere, breakdownLimit);
  const draftVersions = await tx.campaignDraftVersion.count();
  const missingCitations = draftVersions === 0 ? 0 : await tx.campaignDraftVersion.count({ where: { citations: { equals: [] } } });
  const failedRuns = await tx.analyticsAggregationRun.count({ where: { status: 'FAILED' } });
  const mailboxCount = await tx.mailboxConnection.count();
  const calendarCount = await tx.calendarConnection.count();
  const incompleteOpportunities = opportunities.filter((row) => !row.accountId || !row.expectedClose).length;
  const linked = await tx.salesAttributionLink.findMany({ select: { opportunityId: true }, distinct: ['opportunityId'] });
  const linkedIds = new Set(linked.map((row) => row.opportunityId));
  const unknownAttribution = opportunities.filter((row) => !linkedIds.has(row.id)).length;
  const currencies = moneyByCurrency(opportunities);
  const conversion = cohortIds.length === 0
    ? { status: 'INSUFFICIENT_DATA' as const, numerator: null, denominator: 0, note: 'No leads were created in this range.' }
    : withHistory < cohortIds.length
      ? { status: 'HISTORY_INCOMPLETE' as const, numerator: null, denominator: cohortIds.length, note: 'Some leads have no stage-history row, so conversion is not inferred from the current stage.' }
      : { status: 'ACTUAL' as const, numerator: withHistory, denominator: cohortIds.length, note: 'Numerator is cohort members with a recorded stage entry.' };
  const metrics: MetricRow[] = [
    countMetric('crm.active_leads', active, 'ACTUAL', 'Current population of unarchived leads.'),
    countMetric('crm.qualified_leads', qualified, 'ACTUAL', 'Current QUALIFIED or SALES_ACCEPTED population. Not customers.'),
    countMetric('crm.review_required', review, 'ACTUAL', 'Current REVIEW_REQUIRED population.'),
    countMetric('crm.new_leads', createdLeads, 'ACTUAL', 'Created in the selected half-open range.'),
    countMetric('crm.suppressed', suppressed, 'ACTUAL', 'Suppressed leads stay in the active population and are excluded from preparation.'),
    countMetric('crm.human_owned', humanOwned, 'ACTUAL', 'Human-owned leads are not counted as lost.'),
    countMetric('campaign.total', campaignCount, 'INTERNAL_ONLY', 'Campaign records. Sending is not authorized.'),
    countMetric('campaign.simulations', simulations, 'SIMULATED', 'Completed simulations are not live sends.'),
    countMetric('campaign.drafts', draftCampaigns, 'INTERNAL_ONLY', 'Draft campaigns are not live campaigns.'),
    countMetric('campaign.approved', approvedCampaigns, 'INTERNAL_ONLY', 'Approval does not authorize delivery.'),
    countMetric('campaign.draft_rows', campaignDrafts, 'INTERNAL_ONLY', 'Prepared drafts are not sent emails.'),
    statusMetric('campaign.delivery', 'UNAVAILABLE', 'Live delivery is not authorized. Missing replies are not zero interest.'),
    countMetric('email.drafts', emailDrafts, 'INTERNAL_ONLY', 'Drafts are not sent mail.'),
    countMetric('email.local_capture', mailCounts.LOCAL_CAPTURE ?? 0, 'LOCAL_CAPTURE', 'Shown separately from provider-verified mail.'),
    countMetric('email.stub', mailCounts.STUB_TEST ?? 0, 'STUB_TEST', 'Fixtures are excluded from genuine engagement.'),
    countMetric('email.provider_verified', mailCounts.PROVIDER_VERIFIED ?? 0, 'PROVIDER_VERIFIED', 'Only REAL_PROVIDER_VERIFIED provenance.'),
    accepted > 0 ? countMetric('email.sent', accepted, 'PROVIDER_VERIFIED', `${attempts} send attempts were measured separately.`) : statusMetric('email.sent', 'UNAVAILABLE', 'No provider acceptance evidence. Attempts are not deliveries.'),
    countMetric('whatsapp.drafts', whatsappDrafts, 'INTERNAL_ONLY', 'Drafts are not customer replies.'),
    countMetric('whatsapp.stub', whatsappCounts.STUB_TEST ?? 0, 'STUB_TEST', 'Fixtures are not genuine customer activity.'),
    countMetric('whatsapp.provider_verified', whatsappCounts.PROVIDER_VERIFIED ?? 0, 'PROVIDER_VERIFIED', 'Only provider-verified origins.'),
    countMetric('meetings.internal', meetings, 'INTERNAL_ONLY', 'Internal bookings are not external confirmations.'),
    countMetric('meetings.held', held, 'ACTUAL', 'Counted only from HELD outcome rows.'),
    countMetric('meetings.no_show', noShow, 'ACTUAL', 'Counted only from NO_SHOW outcome rows.'),
    externalLinks > 0 ? countMetric('meetings.external', externalLinks, 'PROVIDER_VERIFIED', 'Provider event ids are present.') : statusMetric('meetings.external', 'UNAVAILABLE', 'No provider event id is stored.'),
    countMetric('agents.completed', runs.find((row) => row.state === 'COMPLETED')?._count._all ?? 0, 'ACTUAL', 'WAITING_APPROVAL is not completed.'),
    countMetric('agents.failed', runs.find((row) => row.state === 'FAILED')?._count._all ?? 0, 'ACTUAL', 'WAITING_EXTERNAL_EVIDENCE is not a failure.'),
    countMetric('agents.waiting_approval', runs.find((row) => row.state === 'WAITING_APPROVAL')?._count._all ?? 0, 'INTERNAL_ONLY', 'Waiting for approval is not a completed workflow.'),
    countMetric('agents.waiting_evidence', runs.find((row) => row.state === 'WAITING_EXTERNAL_EVIDENCE')?._count._all ?? 0, 'INTERNAL_ONLY', 'Waiting for external evidence is not a failure.'),
    countMetric('agents.handoffs', handoffs, 'ACTUAL', 'Open handoff requests. A recovered retry is not another success.'),
    countMetric('usage.calls', usage.length, 'ACTUAL', 'Retry rows are excluded from this count.'),
    costMetric(estimated, recorded, localUsage.length),
    localUsage.length === 0 ? statusMetric('usage.local_unmetered', 'UNKNOWN_COST', 'No local model call is recorded.') : statusMetric('usage.local_unmetered', 'LOCAL_UNMETERED_COST', `${localUsage.length} local calls. A stored cost of 0 is not electricity or compute cost.`),
    opportunities.length === 0 ? statusMetric('revenue.pipeline', 'INSUFFICIENT_DATA', 'No opportunity amounts are recorded.') : statusMetric('revenue.pipeline', 'ACTUAL', 'Values stay split by currency.'),
    opportunities.length === 0 ? statusMetric('revenue.forecast', 'INSUFFICIENT_DATA', 'No probability inputs are recorded.') : statusMetric('revenue.forecast', 'FORECAST_ESTIMATE', 'Amount times recorded probability. Not money received.'),
    opportunities.some((row) => row.stage === 'WON') ? statusMetric('revenue.won', 'ACTUAL', 'Closed-won amounts by currency. Not recognized revenue.') : statusMetric('revenue.won', 'INSUFFICIENT_DATA', 'No won opportunities are recorded.'),
    statusMetric('revenue.recognized', 'UNAVAILABLE', 'No financial recognition source exists.'),
    countMetric('quality.missing_consent', unknownConsent, 'ACTUAL', 'CONSENT_UNKNOWN is not treated as consent.'),
    countMetric('quality.unrated', unrated, 'ACTUAL', 'UNRATED is missing a grade, not a failed qualification.'),
    sampledCount('quality.missing_industry', dimensions, 'Blank account industry. Nothing was filled in.'),
    sampledCount('quality.missing_geography', dimensions, 'Blank account country.'),
    sampledCount('quality.missing_company_size', dimensions, 'Blank company size range.'),
    sampledCount('quality.missing_contact_verification', dimensions, 'No contact, or verification status UNKNOWN.'),
    sampledCount('quality.missing_icp', dimensions, 'No ICP name is stored.'),
    sampledCount('quality.stale_qualification', dimensions, 'last_researched_at is older than 90 days. A null time is not stale.'),
    draftVersions === 0 ? statusMetric('quality.missing_citations', 'INSUFFICIENT_DATA', 'No campaign draft version exists to inspect.') : countMetric('quality.missing_citations', missingCitations, 'ACTUAL', 'Draft versions whose citation array is empty.'),
    countMetric('quality.failed_runs', failedRuns, 'ACTUAL', 'Stored FAILED aggregation runs.'),
    mailboxCount + calendarCount === 0 ? statusMetric('quality.provider_unconfigured', 'UNAVAILABLE', 'No mailbox or calendar connection row is stored.') : countMetric('quality.provider_unconfigured', mailboxCount + calendarCount, 'ACTUAL', 'Stored connections are not provider-verified events.'),
    opportunities.length === 0 ? statusMetric('quality.incomplete_opportunity', 'INSUFFICIENT_DATA', 'No opportunity exists.') : countMetric('quality.incomplete_opportunity', incompleteOpportunities, 'ACTUAL', 'Missing account or expected close date.'),
    opportunities.length === 0 ? statusMetric('quality.unknown_attribution', 'INSUFFICIENT_DATA', 'No opportunity exists to attribute.') : countMetric('quality.unknown_attribution', unknownAttribution, 'ACTUAL', 'No confirmed link. Proximity is not attribution.'),
    statusMetric('quality.missing_currency', 'UNAVAILABLE', 'Currency is required on every opportunity row, so a missing currency cannot be observed.'),
  ];
  return {
    version: ANALYTICS_DEFINITION_VERSION,
    metrics,
    funnel: stages.map((row) => ({ stage: row.stage, population: row._count._all, entries: history.find((item) => item.toStage === row.stage)?._count._all ?? 0 })),
    conversion,
    groups: suppress([
      ...sources.map((row) => ({ dimension: 'source', key: row.sourceType, count: row._count._all, sampled: false })),
      ...dimensions.groups.filter((row) => row.dimension !== 'grade').map((row) => ({ ...row, sampled: dimensions.truncated })),
      ...grades.map((row) => ({ dimension: 'grade', key: row.grade, count: row._count._all, sampled: false })),
    ]),
    currencies,
    limitations: [
      'External email delivery, WhatsApp delivery, and calendar provider confirmation stay unavailable unless a verified source row exists.',
      'Recognized revenue is unavailable. A won opportunity is not an invoice.',
      'Automatic revenue attribution is unknown until a person confirms a direct link.',
      dimensions.truncated
        ? `PARTIAL. Breakdown limit ${ANALYTICS_BREAKDOWN_LIMIT}. Sampled breakdowns and data-quality counts cover the first ${dimensions.scanned} of ${dimensions.total} active leads and are not full-tenant totals. SQL population totals stay complete.`
        : `Lead breakdowns use stored account industry, country, and size. Contact names are not included. Breakdown limit ${ANALYTICS_BREAKDOWN_LIMIT}.`,
      'Owner breakdowns are assigned or unassigned. Individual owner names are not exposed.',
      `${suppressed} suppressed leads and ${humanOwned} human-owned leads are excluded from preparation eligibility, not from the active lead population.`,
    ],
  };
}

function countMetric(key: string, value: number, classification: MetricStatus, note: string): MetricRow {
  const definition = METRIC_CATALOG.find((metric) => metric.key === key);
  return { key, version: ANALYTICS_DEFINITION_VERSION, status: classification, value: String(value), unit: definition?.unit ?? 'count', included: value, excluded: 0, classification, note };
}

function statusMetric(key: string, status: MetricStatus, note: string): MetricRow {
  const definition = METRIC_CATALOG.find((metric) => metric.key === key);
  return { key, version: ANALYTICS_DEFINITION_VERSION, status, value: null, unit: definition?.unit ?? 'status', included: 0, excluded: 0, classification: status, note };
}

function messageClass(value: string): 'LOCAL_CAPTURE' | 'STUB_TEST' | 'PROVIDER_VERIFIED' | 'UNKNOWN' {
  if (value === 'REAL_PROVIDER_VERIFIED') return 'PROVIDER_VERIFIED';
  if (['LOCAL_CAPTURE', 'LOCAL_TESTED', 'GMAIL', 'MICROSOFT_GRAPH'].includes(value)) return 'LOCAL_CAPTURE';
  if (/stub|fixture|local test/i.test(value)) return 'STUB_TEST';
  return 'UNKNOWN';
}

function fold(rows: Array<{ key: string; count: number }>): Record<string, number> {
  return rows.reduce<Record<string, number>>((totals, row) => ({ ...totals, [row.key]: (totals[row.key] ?? 0) + row.count }), {});
}

function suppress(rows: Array<{ dimension: string; key: string; count: number; sampled: boolean }>): AnalyticsBundle['groups'] {
  return rows.map((row) => {
    const status = breakdownGroupStatus(row.count, row.sampled);
    return { dimension: row.dimension, key: status === 'SMALL_COHORT' ? 'SUPPRESSED' : row.key, count: row.count, status };
  });
}

function sampledCount(key: string, dimensions: { truncated: boolean; scanned: number; total: number; missingIndustry: number; missingGeography: number; missingCompanySize: number; missingContactVerification: number; missingIcp: number; staleQualification: number }, note: string): MetricRow {
  const value = key === 'quality.missing_industry' ? dimensions.missingIndustry
    : key === 'quality.missing_geography' ? dimensions.missingGeography
      : key === 'quality.missing_company_size' ? dimensions.missingCompanySize
        : key === 'quality.missing_contact_verification' ? dimensions.missingContactVerification
          : key === 'quality.missing_icp' ? dimensions.missingIcp
            : dimensions.staleQualification;
  if (!dimensions.truncated) return countMetric(key, value, 'ACTUAL', note);
  return countMetric(key, value, 'PARTIAL', `PARTIAL. First ${dimensions.scanned} of ${dimensions.total} active leads. Not a full-tenant total. ${note}`);
}

function costMetric(estimated: Array<{ costMinor: number }>, recorded: Array<{ costMinor: number }>, localCount: number): MetricRow {
  if (recorded.length > 0) return countMetric('usage.estimated_cost', recorded.reduce((sum, row) => sum + row.costMinor, 0), 'RECORDED_PROVIDER_CHARGE', 'Sum of stored provider cost_minor above zero. A default of zero is not a bill.');
  if (estimated.length > 0) return countMetric('usage.estimated_cost', estimated.reduce((sum, row) => sum + row.costMinor, 0), 'ESTIMATED_MODEL_COST', 'Sum of stored estimated cost_minor. This does not rewrite older rows.');
  return statusMetric('usage.estimated_cost', localCount > 0 ? 'LOCAL_UNMETERED_COST' : 'UNKNOWN', localCount > 0 ? 'Only local calls are recorded. Their zero is not a measured cost.' : 'No priced provider usage is recorded.');
}

function moneyByCurrency(rows: Array<{ stage: string; currency: string; amountMinor: number; probabilityBps: number }>): AnalyticsBundle['currencies'] {
  const totals = new Map<string, { pipeline: number; forecast: number; won: number }>();
  for (const row of rows) {
    const current = totals.get(row.currency) ?? { pipeline: 0, forecast: 0, won: 0 };
    if (row.stage === 'WON') current.won += row.amountMinor;
    else if (row.stage !== 'LOST') {
      current.pipeline += row.amountMinor;
      current.forecast += forecastMinor(row.amountMinor, row.probabilityBps);
    }
    totals.set(row.currency, current);
  }
  return [...totals.entries()].map(([currency, amounts]) => ({ currency, pipelineMinor: String(amounts.pipeline), forecastMinor: String(amounts.forecast), wonMinor: String(amounts.won) }));
}
