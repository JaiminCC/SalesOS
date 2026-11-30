'use client';
import React, { useEffect, useState } from 'react';
import { managementRequest, openNavigation } from '../../lib/auth-client';
import { rememberNavigation } from '../../lib/navigation-context';
import { agentPage } from './AgentWorkspace';
import { ErrorState, LoadingState, ManagementPageHeader, ManagementPageLayout } from './kit';

const sections = ['Overview', 'Directory', 'Templates', 'Runs', 'Inspector', 'Handoffs', 'Policy', 'Analytics'];

const domainPages = { campaign: ['campaigns', 'campaign'], mailbox_draft: ['inbox', 'mailbox_draft', 'salesos-inbox-section', 'drafts'], whatsapp_conversation: ['whatsapp', 'whatsapp_conversation', 'salesos-whatsapp-section', 'conversations'], calendar_meeting: ['meetings', 'calendar_meeting', 'salesos-calendar-section', 'meetings'] };

export default function ControlCenterDesk({ permissions = [], notify, onNavigate }) {
  const canRun = permissions.includes('agents.execute');
  const canManage = permissions.includes('agents.workflows.manage');
  const canPause = permissions.includes('agents.pause');
  const canReview = permissions.includes('agents.approvals.review');
  const [section, setSection] = useState('Overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [overview, setOverview] = useState(null);
  const [agents, setAgents] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [workflows, setWorkflows] = useState([]);
  const [runs, setRuns] = useState([]);
  const [run, setRun] = useState(null);
  const [handoffs, setHandoffs] = useState([]);
  const [name, setName] = useState('Qualified lead research');
  const [template, setTemplate] = useState('LEAD_RESEARCH_AND_QUALIFICATION');
  const [definitionId, setDefinitionId] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [summary, directory, plans, rows, open, executions] = await Promise.all([
        managementRequest('workflows/overview'),
        managementRequest('workflows/directory'),
        managementRequest('workflows/templates'),
        managementRequest('workflows/list'),
        managementRequest('workflows/handoffs'),
        managementRequest('workflows/runs'),
      ]);
      setOverview(summary);
      setAgents(directory);
      setTemplates(plans);
      setWorkflows(rows);
      setHandoffs(open);
      setRuns(executions);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function createAndStart(evidenceMode) {
    const created = await managementRequest('workflows/create', { name, template });
    await managementRequest('workflows/publish', { id: created.id });
    const started = await managementRequest('workflows/start', { definitionId: created.id, goal: name, evidenceMode, maxSteps: 16 });
    setDefinitionId(created.id);
    const inspected = await managementRequest('workflows/inspect', { id: started.id });
    setRun(inspected);
    setSection('Inspector');
    notify(inspected.state === 'COMPLETED' ? 'Internal workflow completed. Nothing was sent.' : `Workflow is ${inspected.state}. Nothing was sent.`);
    await load();
  }

  async function act(path, body, message) {
    if (!run) return;
    await managementRequest(path, { id: run.id, ...body });
    const inspected = await managementRequest('workflows/inspect', { id: run.id });
    setRun(inspected);
    notify(message);
  }

  return (
    <ManagementPageLayout>
      <ManagementPageHeader eyebrow="LIVE AGENTS" title="Agent Control Center" description="Internal workflows run on the server. EXTERNAL ACTIONS BLOCKED. Email, WhatsApp, and external calendar writes stay blocked." />
      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <LoadingState label="Loading workflows" />}
      {!loading && (
        <>
          <div className="filter-row" role="group" aria-label="Workflow sections">
            {sections.map((item) => <button key={item} type="button" className="btn" onClick={() => setSection(item)}>{item}</button>)}
          </div>
          {section === 'Overview' && overview && (
            <div className="kpi-grid">
              {[['Agents', overview.agents], ['Completed', overview.completed], ['Waiting approval', overview.waitingApproval], ['Emails sent', overview.emailsSent], ['External meetings', overview.externalMeetings]].map(([label, value]) => (
                <article className="kpi" key={label}><small>{label}</small><strong>{String(value)}</strong></article>
              ))}
              <p>EXTERNAL SEND — {overview.externalSend}</p>
            </div>
          )}
          {section === 'Directory' && (
            <ul>{agents.map((agent) => <li key={agent.type}><strong>{agent.type}</strong> — {agent.purpose} Tools: {agent.tools.join(', ')}. External send blocked. <button className="btn" type="button" onClick={() => onNavigate(agentPage(agent.type))}>Open {agent.type}</button></li>)}</ul>
          )}
          {section === 'Templates' && canManage && (
            <form onSubmit={(event) => { event.preventDefault(); createAndStart('AUTHENTIC').catch((cause) => setError(cause.message)); }}>
              <label>Workflow name<input aria-label="Workflow name" value={name} onChange={(event) => setName(event.target.value)} /></label>
              <label>Template<select aria-label="Workflow template" value={template} onChange={(event) => setTemplate(event.target.value)}>{templates.map((item) => <option key={item.template} value={item.template}>{item.template}</option>)}</select></label>
              <button className="btn btn-primary" type="submit">Publish and start</button>
              <button className="btn" type="button" onClick={() => onNavigate('workflow')}>Open workflow builder</button>
              <button className="btn" type="button" onClick={() => managementRequest('workflows/validate', { tool: 'mailbox.send' }).then((result) => notify(result.ok ? 'Allowed' : result.code)).catch((cause) => setError(cause.message))}>Reject send tool</button>
              {definitionId && <p>Latest definition stays on the server. The address bar has no database id.</p>}
            </form>
          )}
          {section === 'Runs' && <ul>{runs.map((item) => <li key={item.goal + item.state}>{item.goal} · {item.state} <button className="btn" type="button" onClick={() => managementRequest('workflows/inspect', { id: item.id }).then((inspected) => { setRun(inspected); setSection('Inspector'); }).catch((cause) => setError(cause.message))}>Open run</button></li>)}{workflows.map((item) => <li key={item.name}>{item.name} · {item.state}</li>)}</ul>}
          {section === 'Inspector' && run && (
            <div>
              <p>State {run.state}. Version pinned. Steps {run.consumedSteps} of {run.maxSteps}. Evidence flag {run.evidenceMode}. {run.externalSend}</p>
              <ul>{run.steps.map((step) => <li key={step.stepKey}>{step.agentType} · {step.tool} · {step.stepKey} · {step.state} · attempt {step.attempt ?? 0}</li>)}</ul>
              <ul>{run.artifacts.map((item) => <li key={item.stepKey}>{item.type} · {item.provenance ?? 'UNKNOWN'} · {item.domainType ?? 'orchestration'} · {item.origin}{domainPages[item.domainType] && item.domainId && <button className="btn" type="button" onClick={() => openNavigation({ resourceType: domainPages[item.domainType][1], resourceId: item.domainId, action: 'view' }).then((opened) => { const target = domainPages[item.domainType]; if (target[2]) window.sessionStorage.setItem(target[2], target[3]); rememberNavigation(target[1], 'view', opened.token); onNavigate(target[0], 'view'); }).catch((cause) => setError(cause.message))}>Open domain record</button>}</li>)}</ul>
              {canPause && run.state === 'WAITING_EXTERNAL_EVIDENCE' && <button className="btn" type="button" onClick={() => act('workflows/pause', {}, 'Workflow paused.')}>Pause workflow</button>}
              {canPause && run.state === 'PAUSED' && <button className="btn" type="button" onClick={() => act('workflows/resume', {}, 'Workflow resumed.')}>Resume workflow</button>}
              {permissions.includes('agents.cancel') && <button className="btn" type="button" onClick={() => act('workflows/cancel', {}, 'Workflow cancelled. Sent messages stay at zero.')}>Cancel workflow</button>}
              {canReview && run.steps.some((step) => step.state === 'WAITING_APPROVAL') && <button className="btn" type="button" onClick={() => managementRequest('workflows/approvals/decide', { runId: run.id, stepKey: run.steps.find((step) => step.state === 'WAITING_APPROVAL').stepKey, decision: 'APPROVED' }).then(() => managementRequest('workflows/inspect', { id: run.id })).then((inspected) => { setRun(inspected); notify('Approval recorded. Nothing was sent.'); }).catch((cause) => setError(cause.message))}>Approve step</button>}
            </div>
          )}
          {section === 'Handoffs' && (
            <ul>{handoffs.map((item) => <li key={item.id}>{item.reason} · {item.status}{permissions.includes('agents.handoffs.manage') && item.status === 'OPEN' && <button className="btn" type="button" onClick={() => managementRequest('workflows/handoffs/resolve', { id: item.id }).then(() => { notify('Handoff resolved. No external action resumed.'); load(); }).catch((cause) => setError(cause.message))}>Resolve handoff</button>}</li>)}</ul>
          )}
          {section === 'Policy' && canManage && (
            <button className="btn" type="button" onClick={() => managementRequest('workflows/policy', { maxSteps: 8, maxModelCalls: 4, timeZone: 'UTC', enabledAgents: agents.map((agent) => agent.type) }).then(() => notify('Policy saved. External send remains disabled.')).catch((cause) => setError(cause.message))}>Save internal policy</button>
          )}
          {section === 'Analytics' && overview && <p>Completed internal runs: {overview.completed}. Emails sent: {overview.emailsSent}. WhatsApp sent: {overview.whatsappSent}. External meetings: {overview.externalMeetings}.</p>}
          {!canRun && <p>You can inspect workflows. Starting a run needs execution permission.</p>}
        </>
      )}
    </ManagementPageLayout>
  );
}
