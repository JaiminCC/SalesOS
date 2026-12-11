'use client';
import React, { useEffect, useState } from 'react';
import { managementRequest } from '../../lib/auth-client';
import { ErrorState, LoadingState, ManagementPageHeader, ManagementPageLayout } from './kit';

export const AGENT_SCREENS = [
  ['agent-discovery', 'LEAD_DISCOVERY', 'Lead Discovery Agent', 'Shows CRM records this organization already stored. Research notes are internal. No outbound research provider is called.'],
  ['agent-qualification', 'LEAD_QUALIFICATION', 'Lead Qualification Agent', 'Explains the stored ICP score. The explanation is deterministic and is not a model judgement or permission to contact.'],
  ['agent-campaign', 'CAMPAIGN_STRATEGY', 'Campaign Strategy Agent', 'Prepares a draft campaign, audience counts, and sequence notes. Sending stays NOT_AUTHORIZED.'],
  ['agent-email', 'EMAIL_CONVERSATION', 'Email Conversation Agent', 'Reads captured mailbox context and can store a non-sending draft. Live Gmail and Microsoft send are not authorized.'],
  ['agent-whatsapp', 'WHATSAPP_CONVERSATION', 'WhatsApp Conversation Agent', 'Reads stored conversation context and consent. Drafts stay AWAITING_REVIEW. Live WhatsApp send is not authorized.'],
  ['agent-meeting', 'MEETING_SCHEDULING', 'Meeting Scheduling Agent', 'Proposes an internal draft only when stored inbound evidence allows it. No invitation, Meet link, or calendar write is created.'],
  ['agent-knowledge', 'PRODUCT_KNOWLEDGE', 'Product Knowledge Agent', 'Returns published product text and the citation chunks that support it.'],
  ['agent-compliance', 'COMPLIANCE_POLICY', 'Compliance and Policy Agent', 'Persists deterministic suppression, consent, and takeover counts. A model cannot disable those checks.'],
];

export function agentPage(agentType) {
  return AGENT_SCREENS.find((row) => row[1] === agentType)?.[0] ?? 'control';
}

export default function AgentWorkspace({ agentType, notify, onNavigate }) {
  const screen = AGENT_SCREENS.find((row) => row[1] === agentType);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [running, setRunning] = useState(false);
  const [runState, setRunState] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setData(await managementRequest('workflows/agents/screen', { agentType }));
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [agentType]);

  async function runFixture() {
    if (running || !data?.tools?.[0]) return;
    setRunning(true);
    setError('');
    try {
      const created = await managementRequest('workflows/drafts/create', { name: `Fixture ${agentType}` });
      const draft = await managementRequest('workflows/drafts/get', { id: created.id });
      const tool = data.tools[0];
      const sideEffect = tool.endsWith('.read') || tool.endsWith('.search') || tool === 'compliance.review' ? 'PURE_READ' : 'INTERNAL_PROPOSAL';
      const graph = [{ stepKey: 'check', agentType, tool, dependsOn: [], approval: 'none', sideEffect, retries: 0, timeoutMs: 10000, onFailure: 'stop', condition: 'always' }];
      const saved = await managementRequest('workflows/drafts/save', { id: created.id, revision: draft.revision, graphJson: JSON.stringify(graph), maxSteps: 4 });
      if (!saved.validation?.ok) throw new Error(`Validation ${saved.validation?.code || 'rejected'}`);
      await managementRequest('workflows/publish', { id: created.id });
      const started = await managementRequest('workflows/start', { definitionId: created.id, goal: `Labeled fixture for ${agentType}`, evidenceMode: 'LABELED_FIXTURE', maxSteps: 4 });
      setRunState(started.state);
      notify(`Labeled fixture run is ${started.state}. This is not a model execution. Nothing was sent.`);
      await load();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <ManagementPageLayout>
      <ManagementPageHeader eyebrow="SPECIALIST AGENT" title={screen?.[2] ?? agentType} description={screen?.[3]} actions={<button className="btn" type="button" onClick={() => onNavigate('control')}>Back to Agent Control</button>} />
      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <LoadingState label="Loading agent" />}
      {data && (
        <>
          <p>Version {data.version}. State {data.enabled ? 'Enabled by policy' : 'Disabled by policy'}. External send {data.externalSend}.</p>
          <p>Purpose: {data.purpose}</p>
          <h3>Permitted tools</h3>
          <ul>{data.tools.map((tool) => <li key={tool}>{tool}</li>)}</ul>
          <p>Budget {data.budget.maxSteps} steps and {data.budget.maxModelCalls} model calls. Timeout {data.timeoutMs} ms. Retries {data.retries}.</p>
          <div className="kpi-grid">
            {[['Active runs', data.active], ['Completed steps', data.completed], ['Failed or blocked', data.failed]].map(([label, value]) => (
              <article className="kpi" key={label}><small>{label}</small><strong>{String(value)}</strong></article>
            ))}
          </div>
          <p>Fixture execution uses the stored workflow engine. It is not a live model call and cannot send.</p>
          <button className="btn btn-primary" type="button" disabled={running || !data.enabled} onClick={() => runFixture()}>{running ? 'Running labeled fixture' : 'Run labeled fixture'}</button>
          {runState && <p>Latest labeled fixture state {runState}.</p>}
          <p>Last error: {data.lastError ?? 'None recorded'}.</p>
          <h3>Recent steps</h3>
          <ul>{data.steps.map((step) => <li key={step.stepKey + step.state}>{step.stepKey} · {step.state} · attempt {step.attempt} · lease {step.leaseVersion}</li>)}{data.steps.length === 0 && <li>No runs for this agent yet.</li>}</ul>
          <h3>Generated artifacts</h3>
          <ul>{data.artifacts.map((item) => <li key={item.stepKey + item.type}>{item.stepKey} · {item.type} · {item.provenance} · {item.domainType ?? 'orchestration only'} · {item.origin}</li>)}{data.artifacts.length === 0 && <li>No artifacts yet.</li>}</ul>
          <button className="btn" type="button" onClick={() => { notify('Opened from the directory. The address has no database id.'); onNavigate('workflow'); }}>Open workflow builder</button>
        </>
      )}
    </ManagementPageLayout>
  );
}
