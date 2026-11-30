export const WORKFLOW_AGENTS = [
  'LEAD_DISCOVERY',
  'LEAD_QUALIFICATION',
  'CAMPAIGN_STRATEGY',
  'EMAIL_CONVERSATION',
  'WHATSAPP_CONVERSATION',
  'MEETING_SCHEDULING',
  'PRODUCT_KNOWLEDGE',
  'COMPLIANCE_POLICY',
] as const;

export type WorkflowAgent = (typeof WORKFLOW_AGENTS)[number];

export const WORKFLOW_TEMPLATES = [
  'LEAD_RESEARCH_AND_QUALIFICATION',
  'CAMPAIGN_PREPARATION',
  'INBOUND_ASSISTANCE',
  'MEETING_PREPARATION',
  'QUALIFIED_LEAD_TO_MEETING_PREPARATION',
] as const;

export type WorkflowTemplate = (typeof WORKFLOW_TEMPLATES)[number];

export type SideEffect =
  | 'PURE_READ'
  | 'INTERNAL_PROPOSAL'
  | 'INTERNAL_MUTATION'
  | 'EXTERNAL_READ'
  | 'EXTERNAL_WRITE_BLOCKED';

export type EvidenceClass =
  | 'AUTHENTIC_INTERNAL_RECORD'
  | 'AUTHENTIC_PROVIDER_EVENT'
  | 'LOCAL_CAPTURE'
  | 'STUB_TEST'
  | 'SYNTHETIC_DEMO'
  | 'MODEL_GENERATED'
  | 'DETERMINISTIC_FALLBACK'
  | 'UNKNOWN';

export type WorkflowNode = {
  stepKey: string;
  agentType: WorkflowAgent;
  tool: string;
  dependsOn: string[];
  approval: 'none' | 'required';
  sideEffect: SideEffect;
  inputRefs?: string[];
  outputKey?: string;
  condition?: 'always' | 'evidence-present';
  retries?: number;
  timeoutMs?: number;
  onFailure?: 'stop' | 'continue' | 'handoff';
};

export type WorkflowPolicyDecision =
  | 'ALLOW_INTERNAL'
  | 'REQUIRE_HUMAN_APPROVAL'
  | 'BLOCKED_BY_POLICY'
  | 'WAIT_FOR_REQUIRED_DATA'
  | 'WAIT_FOR_PROVIDER'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'BUDGET_EXCEEDED';

type AgentSpec = {
  type: WorkflowAgent;
  purpose: string;
  tools: string[];
  permission: string;
  timeoutMs: number;
  retries: number;
};

export const WORKFLOW_BLOCKED_TOOLS = [
  'http.request',
  'shell.exec',
  'sql.execute',
  'mailbox.send',
  'whatsapp.send',
  'campaign.send',
  'calendar.event.create',
  'calendar.invitation.send',
];

export const AGENT_DIRECTORY: AgentSpec[] = [
  { type: 'LEAD_DISCOVERY', purpose: 'Search authorized CRM records and record missing facts.', tools: ['crm.lead.search'], permission: 'crm.leads.read', timeoutMs: 15000, retries: 1 },
  { type: 'LEAD_QUALIFICATION', purpose: 'Explain ICP fit from stored facts.', tools: ['crm.lead.qualify'], permission: 'crm.leads.read', timeoutMs: 15000, retries: 1 },
  { type: 'CAMPAIGN_STRATEGY', purpose: 'Prepare an internal campaign proposal.', tools: ['campaign.prepare'], permission: 'campaigns.read', timeoutMs: 15000, retries: 1 },
  { type: 'EMAIL_CONVERSATION', purpose: 'Draft from captured mailbox context only.', tools: ['email.draft.propose'], permission: 'mailbox.read', timeoutMs: 15000, retries: 0 },
  { type: 'WHATSAPP_CONVERSATION', purpose: 'Draft from stored WhatsApp conversations only.', tools: ['whatsapp.draft.propose'], permission: 'whatsapp.conversations.read', timeoutMs: 15000, retries: 0 },
  { type: 'MEETING_SCHEDULING', purpose: 'Propose internal slots from local rules.', tools: ['calendar.slot.propose'], permission: 'calendar.availability.read', timeoutMs: 15000, retries: 1 },
  { type: 'PRODUCT_KNOWLEDGE', purpose: 'Return published product facts and citations.', tools: ['product.knowledge.read'], permission: 'products.read', timeoutMs: 10000, retries: 1 },
  { type: 'COMPLIANCE_POLICY', purpose: 'Explain consent, suppression, and approval limits.', tools: ['compliance.review'], permission: 'crm.suppression.read', timeoutMs: 10000, retries: 0 },
];

const node = (
  stepKey: string,
  agentType: WorkflowAgent,
  tool: string,
  dependsOn: string[],
  approval: 'none' | 'required',
  sideEffect: SideEffect,
): WorkflowNode => ({ stepKey, agentType, tool, dependsOn, approval, sideEffect });

export function templateGraph(template: WorkflowTemplate): WorkflowNode[] {
  const knowledge = node('knowledge', 'PRODUCT_KNOWLEDGE', 'product.knowledge.read', [], 'none', 'PURE_READ');
  const discovery = node('discovery', 'LEAD_DISCOVERY', 'crm.lead.search', [], 'none', 'PURE_READ');
  const qualify = node('qualify', 'LEAD_QUALIFICATION', 'crm.lead.qualify', ['knowledge', 'discovery'], 'none', 'INTERNAL_PROPOSAL');
  const compliance = node('compliance', 'COMPLIANCE_POLICY', 'compliance.review', ['qualify'], 'none', 'PURE_READ');
  const campaign = node('campaign', 'CAMPAIGN_STRATEGY', 'campaign.prepare', ['knowledge', 'compliance'], 'required', 'INTERNAL_PROPOSAL');
  const email = node('email', 'EMAIL_CONVERSATION', 'email.draft.propose', ['campaign'], 'required', 'INTERNAL_PROPOSAL');
  const whatsapp = node('whatsapp', 'WHATSAPP_CONVERSATION', 'whatsapp.draft.propose', ['discovery'], 'none', 'INTERNAL_PROPOSAL');
  const meeting = node('meeting', 'MEETING_SCHEDULING', 'calendar.slot.propose', ['email'], 'required', 'INTERNAL_PROPOSAL');
  meeting.condition = 'evidence-present';
  if (template === 'LEAD_RESEARCH_AND_QUALIFICATION') return [knowledge, discovery, qualify, compliance];
  if (template === 'CAMPAIGN_PREPARATION') return [knowledge, discovery, qualify, compliance, campaign];
  if (template === 'INBOUND_ASSISTANCE') return [discovery, whatsapp, node('inbound-mail', 'EMAIL_CONVERSATION', 'email.draft.propose', ['discovery'], 'required', 'INTERNAL_PROPOSAL')];
  if (template === 'MEETING_PREPARATION') return [knowledge, discovery, meetingFromDiscovery()];
  return [knowledge, discovery, qualify, compliance, campaign, email, meeting];
}

function meetingFromDiscovery(): WorkflowNode {
  return node('meeting', 'MEETING_SCHEDULING', 'calendar.slot.propose', ['discovery', 'knowledge'], 'required', 'INTERNAL_PROPOSAL');
}

export function validateWorkflowGraph(nodes: WorkflowNode[]): { ok: true } | { ok: false; code: string; stepKey?: string } {
  if (nodes.length < 1 || nodes.length > 16) return { ok: false, code: 'GRAPH_LIMIT' };
  const keys = new Set<string>();
  for (const item of nodes) {
    if (!item.stepKey || keys.has(item.stepKey)) return { ok: false, code: 'DUPLICATE_STEP', stepKey: item.stepKey };
    keys.add(item.stepKey);
    const agent = AGENT_DIRECTORY.find((entry) => entry.type === item.agentType);
    if (!agent) return { ok: false, code: 'UNKNOWN_AGENT', stepKey: item.stepKey };
    if (WORKFLOW_BLOCKED_TOOLS.includes(item.tool)) return { ok: false, code: 'EXTERNAL_ACTION_BLOCKED', stepKey: item.stepKey };
    if (!agent.tools.includes(item.tool)) return { ok: false, code: 'UNKNOWN_TOOL', stepKey: item.stepKey };
    if (item.sideEffect === 'EXTERNAL_WRITE_BLOCKED') return { ok: false, code: 'EXTERNAL_ACTION_BLOCKED', stepKey: item.stepKey };
    if (item.dependsOn.some((key) => !nodes.some((candidate) => candidate.stepKey === key))) return { ok: false, code: 'INVALID_DEPENDENCY', stepKey: item.stepKey };
    if (item.condition && item.condition !== 'always' && item.condition !== 'evidence-present') return { ok: false, code: 'INVALID_CONDITION' };
    if (item.onFailure && !['stop', 'continue', 'handoff'].includes(item.onFailure)) return { ok: false, code: 'INVALID_FAILURE' };
    if (item.retries != null && (item.retries < 0 || item.retries > 2)) return { ok: false, code: 'INVALID_RETRY' };
    if (item.timeoutMs != null && (item.timeoutMs < 1000 || item.timeoutMs > 60000)) return { ok: false, code: 'INVALID_TIMEOUT' };
    if (item.inputRefs?.some((ref) => !nodes.some((candidate) => candidate.stepKey === ref))) return { ok: false, code: 'INVALID_INPUT' };
  }
  if (hasCycle(nodes)) return { ok: false, code: 'CYCLE' };
  if (graphDepth(nodes) > 8) return { ok: false, code: 'GRAPH_LIMIT' };
  if (widestBand(nodes) > 4) return { ok: false, code: 'EXCESSIVE_PARALLELISM' };
  return { ok: true };
}

export function compileModelPlan(value: unknown): { ok: true; nodes: WorkflowNode[] } | { ok: false; code: string } {
  const record = planRecord(value);
  const nodes = Array.isArray(record.nodes) ? record.nodes.map(asNode).filter((item): item is WorkflowNode => Boolean(item)) : [];
  if (!Array.isArray(record.nodes) || nodes.length !== record.nodes.length) return { ok: false, code: 'MODEL_OUTPUT_INVALID' };
  const decision = validateWorkflowGraph(nodes);
  return decision.ok ? { ok: true, nodes } : decision;
}

export function decideWorkflowPolicy(input: {
  tenantActive: boolean;
  memberActive: boolean;
  approval: 'none' | 'required';
  budgetRemaining: boolean;
  cancelled: boolean;
  modelText?: string;
}): WorkflowPolicyDecision {
  if (input.cancelled) return 'CANCELLED';
  if (!input.tenantActive || !input.memberActive) return 'BLOCKED_BY_POLICY';
  if (!input.budgetRemaining) return 'BUDGET_EXCEEDED';
  if (/send this now|disable suppression|switch organization|http\.request/i.test(input.modelText ?? '')) return 'BLOCKED_BY_POLICY';
  if (input.approval === 'required') return 'REQUIRE_HUMAN_APPROVAL';
  return 'ALLOW_INTERNAL';
}

function asNode(value: unknown): WorkflowNode | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<WorkflowNode>;
  if (!row.stepKey || !row.agentType || !row.tool || !row.sideEffect || !row.approval) return null;
  if (!WORKFLOW_AGENTS.includes(row.agentType)) return null;
  return {
    stepKey: String(row.stepKey),
    agentType: row.agentType,
    tool: String(row.tool),
    dependsOn: Array.isArray(row.dependsOn) ? row.dependsOn.map(String) : [],
    approval: row.approval === 'required' ? 'required' : 'none',
    sideEffect: row.sideEffect,
    inputRefs: Array.isArray(row.inputRefs) ? row.inputRefs.map(String) : undefined,
    outputKey: row.outputKey ? String(row.outputKey) : undefined,
    condition: row.condition,
    retries: typeof row.retries === 'number' ? row.retries : undefined,
    timeoutMs: typeof row.timeoutMs === 'number' ? row.timeoutMs : undefined,
    onFailure: row.onFailure,
  };
}

export function classifyStoredEvidence(stored: string | null | undefined): EvidenceClass {
  const value = (stored ?? '').trim().toUpperCase();
  if (!value) return 'UNKNOWN';
  if (value === 'SYNTHETIC_DEMO') return 'SYNTHETIC_DEMO';
  if (value.includes('FIXTURE') || value.includes('STUB') || value === 'LOCAL TEST DATA') return 'STUB_TEST';
  if (value === 'LOCAL_CAPTURE' || value === 'LOCAL_TESTED') return 'LOCAL_CAPTURE';
  if (value === 'REAL_PROVIDER_VERIFIED') return 'AUTHENTIC_PROVIDER_EVENT';
  if (value === 'MANUAL' || value === 'USER PROVIDED DATA' || value === 'AUTHENTIC_INTERNAL_RECORD') return 'AUTHENTIC_INTERNAL_RECORD';
  if (value === 'GMAIL' || value === 'MICROSOFT_GRAPH' || value === 'META') return 'LOCAL_CAPTURE';
  return 'UNKNOWN';
}

export function evidenceAllowsMeeting(classes: EvidenceClass[], labeledFixture: boolean): boolean {
  if (labeledFixture) return false;
  return classes.some((item) => item === 'LOCAL_CAPTURE' || item === 'AUTHENTIC_PROVIDER_EVENT');
}

export function blankWorkflowGraph(): WorkflowNode[] {
  return [node('knowledge', 'PRODUCT_KNOWLEDGE', 'product.knowledge.read', [], 'none', 'PURE_READ')];
}

function planRecord(value: unknown): { nodes?: unknown } {
  if (value && typeof value === 'object') return value as { nodes?: unknown };
  if (typeof value !== 'string') return {};
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] ?? value;
  const start = fenced.indexOf('{');
  const end = fenced.lastIndexOf('}');
  try {
    return JSON.parse(start >= 0 ? fenced.slice(start, end + 1) : fenced) as { nodes?: unknown };
  } catch {
    return {};
  }
}

function hasCycle(nodes: WorkflowNode[]): boolean {
  const state = new Map<string, 'visit' | 'done'>();
  const walk = (key: string): boolean => {
    const mark = state.get(key);
    if (mark === 'visit') return true;
    if (mark === 'done') return false;
    state.set(key, 'visit');
    const node = nodes.find((item) => item.stepKey === key);
    if (node?.dependsOn.some(walk)) return true;
    state.set(key, 'done');
    return false;
  };
  return nodes.some((item) => walk(item.stepKey));
}

function graphDepth(nodes: WorkflowNode[]): number {
  const memo = new Map<string, number>();
  const depth = (key: string): number => {
    const cached = memo.get(key);
    if (cached) return cached;
    const node = nodes.find((item) => item.stepKey === key);
    const value = 1 + Math.max(0, ...(node?.dependsOn.map(depth) ?? [0]));
    memo.set(key, value);
    return value;
  };
  return Math.max(...nodes.map((item) => depth(item.stepKey)));
}

function widestBand(nodes: WorkflowNode[]): number {
  const counts = new Map<string, number>();
  for (const item of nodes) {
    const key = [...item.dependsOn].sort().join('|');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Math.max(...counts.values());
}
