'use client';
import React, { useEffect, useState } from 'react';
import { managementRequest, openNavigation, resolveNavigation } from '../../lib/auth-client';
import { recallNavigation, rememberNavigation } from '../../lib/navigation-context';
import { ErrorState, LoadingState, ManagementPageHeader, ManagementPageLayout } from './kit';

const emptyStep = { stepKey: '', agentType: 'PRODUCT_KNOWLEDGE', tool: 'product.knowledge.read', dependsOn: [], approval: 'none', sideEffect: 'PURE_READ', condition: 'always', retries: 0, timeoutMs: 10000, onFailure: 'stop', inputRefs: [], outputKey: '' };

export default function WorkflowBuilder({ mode, permissions, notify, onNavigate }) {
  const canManage = permissions.includes('agents.workflows.manage');
  const canRun = permissions.includes('agents.execute');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rows, setRows] = useState([]);
  const [agents, setAgents] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [draft, setDraft] = useState(null);
  const [graph, setGraph] = useState([]);
  const [maxSteps, setMaxSteps] = useState(16);
  const [name, setName] = useState('Internal preparation');
  const [template, setTemplate] = useState('LEAD_RESEARCH_AND_QUALIFICATION');
  const [history, setHistory] = useState([]);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [preview, setPreview] = useState(null);
  const [savedGraph, setSavedGraph] = useState('');

  async function openRecord(id, action) {
    const opened = await openNavigation({ resourceType: 'agent_workflow', resourceId: id, action });
    rememberNavigation('agent_workflow', action, opened.token);
    onNavigate('workflow', action);
  }

  async function load() {
    setLoading(true);
    setError('');
    try {
      if (mode === 'list' || mode === 'add') {
        const [listed, directory, plans] = await Promise.all([
          managementRequest('workflows/list'),
          managementRequest('workflows/directory'),
          managementRequest('workflows/templates'),
        ]);
        setRows(listed);
        setAgents(directory);
        setTemplates(plans);
        return;
      }
      const token = recallNavigation('agent_workflow', mode);
      if (!token) throw new Error('Open this workflow from the list. The navigation token is missing in this tab.');
      const context = await resolveNavigation(token);
      const [record, directory, compared] = await Promise.all([
        managementRequest('workflows/drafts/get', { id: context.resourceId }),
        managementRequest('workflows/directory'),
        managementRequest('workflows/versions', { id: context.resourceId }),
      ]);
      setDraft(record);
      setGraph(record.graph);
      setSavedGraph(JSON.stringify(record.graph));
      setMaxSteps(record.maxSteps);
      setAgents(directory);
      setHistory(compared);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [mode]);

  function updateStep(index, patch) {
    setGraph((current) => current.map((step, position) => position === index ? { ...step, ...patch } : step));
  }

  async function save() {
    const saved = await managementRequest('workflows/drafts/save', { id: draft.id, revision: draft.revision, graphJson: JSON.stringify(graph), maxSteps });
    setSavedGraph(JSON.stringify(graph));
    setDraft((current) => ({ ...current, revision: saved.revision, validation: saved.validation, graph }));
    notify(saved.validation.ok ? 'Draft saved on the server.' : `Draft saved and rejected: ${saved.validation.code}${saved.validation.stepKey ? ` on ${saved.validation.stepKey}` : ''}.`);
  }

  async function publish() {
    if (!confirmPublish) { setConfirmPublish(true); notify('Confirm publish. A published version cannot be edited.'); return; }
    await managementRequest('workflows/publish', { id: draft.id });
    notify('Published an immutable version. External actions stay blocked.');
    await openRecord(draft.id, 'view');
  }

  return (
    <ManagementPageLayout>
      <ManagementPageHeader eyebrow="WORKFLOW BUILDER" title={mode === 'list' ? 'Workflows' : mode === 'add' ? 'Add workflow' : mode === 'edit' ? 'Edit workflow' : 'Workflow'} description="Graphs are saved on the server. Published versions stay immutable. External send and calendar writes stay blocked." actions={<button className="btn" type="button" onClick={() => onNavigate('control')}>Agent Control</button>} />
      {error && <ErrorState message={error} onRetry={load} />}
      {loading && <LoadingState label="Loading workflow" />}
      {!loading && mode === 'list' && (
        <>
          {canManage && <button className="btn btn-primary" type="button" onClick={() => onNavigate('workflow', 'add')}>Create workflow</button>}
          <ul>{rows.map((row) => (
            <li key={row.name + row.state}>{row.name} · {row.templateKind} · {row.state}
              <button className="btn" type="button" onClick={() => openRecord(row.id, 'view').catch((cause) => setError(cause.message))}>View</button>
              {canManage && <button className="btn" type="button" onClick={() => managementRequest('workflows/drafts/fork', { id: row.id }).then(() => openRecord(row.id, 'edit')).catch((cause) => setError(cause.message))}>Edit</button>}
            </li>
          ))}{rows.length === 0 && <li>No workflows yet.</li>}</ul>
        </>
      )}
      {!loading && mode === 'add' && canManage && (
        <form onSubmit={(event) => {
          event.preventDefault();
          const path = template === 'BLANK' ? 'workflows/drafts/create' : 'workflows/create';
          const body = template === 'BLANK' ? { name } : { name, template };
          managementRequest(path, body).then((created) => openRecord(created.id, 'edit')).catch((cause) => setError(cause.message));
        }}>
          <label>Name<input aria-label="New workflow name" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>Starting point<select aria-label="Starting point" value={template} onChange={(event) => setTemplate(event.target.value)}><option value="BLANK">Blank graph</option>{templates.map((item) => <option key={item.template} value={item.template}>{item.template}</option>)}</select></label>
          <button className="btn btn-primary" type="submit">Create draft</button>
        </form>
      )}
      {!loading && draft && (mode === 'view' || mode === 'edit') && (
        <>
          <p>State {draft.state}. Revision {draft.revision}. {draft.editable ? 'This draft can be saved.' : 'This version is published. Editing creates a new draft.'}</p>
          <p>Validation {draft.validation.ok ? 'accepted' : draft.validation.code}{draft.validation.stepKey ? ` on ${draft.validation.stepKey}` : ''}.</p>
          <h3>Execution preview</h3>
          <ol>{graph.map((step) => <li key={step.stepKey}>{step.stepKey} · {step.agentType} · {step.tool} · depends on {step.dependsOn.join(', ') || 'nothing'} · approval {step.approval}</li>)}</ol>
          <h3>Version history</h3>
          <ul>{history.map((item) => <li key={item.versionNumber}>Version {item.versionNumber}. Added {item.added.join(', ') || 'none'}. Removed {item.removed.join(', ') || 'none'}.</li>)}</ul>
          {mode === 'view' && (
            <div>
              {canManage && <button className="btn" type="button" onClick={() => (draft.editable ? openRecord(draft.id, 'edit') : managementRequest('workflows/drafts/fork', { id: draft.id }).then(() => openRecord(draft.id, 'edit'))).catch((cause) => setError(cause.message))}>Edit draft</button>}
              {canManage && <button className="btn" type="button" disabled={!draft.versions.some((item) => item.published)} onClick={() => managementRequest('workflows/clone', { id: draft.id }).then((copy) => openRecord(copy.id, 'edit')).catch((cause) => setError(cause.message))}>Clone published version</button>}
              {canRun && <label>Evidence flag<select aria-label="Evidence flag" id="evidence-flag" defaultValue="LABELED_FIXTURE"><option value="LABELED_FIXTURE">Labeled fixture</option><option value="AUTHENTIC">Server classifies each source</option></select></label>}
              {canRun && <button className="btn btn-primary" type="button" disabled={draft.state !== 'ACTIVE'} onClick={() => { const evidenceMode = document.getElementById('evidence-flag')?.value === 'AUTHENTIC' ? 'AUTHENTIC' : 'LABELED_FIXTURE'; return managementRequest('workflows/start', { definitionId: draft.id, goal: draft.name, evidenceMode, maxSteps }).then((started) => { setPreview(started); notify(`Run is ${started.state}. Nothing was sent.`); }).catch((cause) => setError(cause.message)); }}>Start authorized run</button>}
              {draft.state !== 'ACTIVE' && <p>Start stays disabled until a valid graph is published.</p>}
              {preview && <p>Run state {preview.state}. The run stays pinned to the published version.</p>}
            </div>
          )}
          {mode === 'edit' && canManage && (
            <form onSubmit={(event) => { event.preventDefault(); save().catch((cause) => setError(cause.message.includes('STALE_REVISION') ? 'This draft changed in another tab. Reload before saving.' : cause.message)); }}>
              <label>Step budget<input aria-label="Step budget" type="number" min="1" max="16" value={maxSteps} onChange={(event) => setMaxSteps(Number(event.target.value))} /></label>
              {graph.map((step, index) => (
                <fieldset key={step.stepKey || index}>
                  <legend>Step {index + 1}</legend>
                  <label>Key<input aria-label={`Step key ${index + 1}`} value={step.stepKey} onChange={(event) => updateStep(index, { stepKey: event.target.value })} /></label>
                  <label>Agent<select aria-label={`Agent ${index + 1}`} value={step.agentType} onChange={(event) => { const agent = agents.find((item) => item.type === event.target.value); updateStep(index, { agentType: event.target.value, tool: agent?.tools[0] ?? step.tool }); }}>{agents.map((agent) => <option key={agent.type} value={agent.type}>{agent.type}</option>)}</select></label>
                  <label>Tool<select aria-label={`Tool ${index + 1}`} value={step.tool} onChange={(event) => updateStep(index, { tool: event.target.value })}>{(agents.find((agent) => agent.type === step.agentType)?.tools ?? [step.tool]).map((tool) => <option key={tool} value={tool}>{tool}</option>)}<option value="mailbox.send">mailbox.send</option></select></label>
                  <label>Depends on<select aria-label={`Dependency ${index + 1}`} value={step.dependsOn[0] ?? ''} onChange={(event) => updateStep(index, { dependsOn: event.target.value ? [event.target.value] : [] })}><option value="">No dependency</option>{graph.filter((item) => item.stepKey !== step.stepKey).map((item) => <option key={item.stepKey} value={item.stepKey}>{item.stepKey}</option>)}</select></label>
                  <label>Approval<select aria-label={`Approval ${index + 1}`} value={step.approval} onChange={(event) => updateStep(index, { approval: event.target.value })}><option value="none">None</option><option value="required">Required</option></select></label>
                  <label>Condition<select aria-label={`Condition ${index + 1}`} value={step.condition ?? 'always'} onChange={(event) => updateStep(index, { condition: event.target.value })}><option value="always">Always</option><option value="evidence-present">Evidence present</option></select></label>
                  <label>Retries<input aria-label={`Retries ${index + 1}`} type="number" min="0" max="2" value={step.retries ?? 0} onChange={(event) => updateStep(index, { retries: Number(event.target.value) })} /></label>
                  <label>Timeout ms<input aria-label={`Timeout ${index + 1}`} type="number" min="1000" max="60000" value={step.timeoutMs ?? 10000} onChange={(event) => updateStep(index, { timeoutMs: Number(event.target.value) })} /></label>
                  <label>On failure<select aria-label={`Failure ${index + 1}`} value={step.onFailure ?? 'stop'} onChange={(event) => updateStep(index, { onFailure: event.target.value })}><option value="stop">Stop</option><option value="continue">Continue</option><option value="handoff">Handoff</option></select></label>
                  <button className="btn" type="button" onClick={() => setGraph((current) => current.filter((_, position) => position !== index))}>Remove step</button>
                  <button className="btn" type="button" disabled={index === 0 || graph[index - 1]?.dependsOn.includes(step.stepKey) || step.dependsOn.includes(graph[index - 1]?.stepKey)} onClick={() => setGraph((current) => { const next = [...current]; const [item] = next.splice(index, 1); next.splice(index - 1, 0, item); return next; })}>Move earlier</button>
                </fieldset>
              ))}
              <button className="btn" type="button" onClick={() => setGraph((current) => [...current, { ...emptyStep, stepKey: `step-${current.length + 1}` }])}>Add step</button>
              <button className="btn btn-primary" type="submit">Save draft</button>
              <button className="btn" type="button" disabled={!draft.validation.ok || JSON.stringify(graph) !== savedGraph} onClick={() => publish().catch((cause) => setError(cause.message))}>{confirmPublish ? 'Confirm publish' : 'Publish version'}</button>
            </form>
          )}
        </>
      )}
    </ManagementPageLayout>
  );
}
