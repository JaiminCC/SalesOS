'use client';
import React, { useEffect, useState } from 'react';
import { managementRequest } from '../../lib/auth-client';
import AnalyticsReports from './AnalyticsReports';
import { ErrorState, LoadingState, ManagementPageHeader, ManagementPageLayout, StatusBadge } from './kit';

const SECTIONS = [
  ['overview', 'Overview', 'analytics/overview'],
  ['executive', 'Executive', 'analytics/overview'],
  ['funnel', 'Funnel', 'analytics/funnel'],
  ['leads', 'Lead intelligence', 'analytics/leads'],
  ['campaigns', 'Campaigns', 'analytics/campaigns'],
  ['email', 'Email', 'analytics/email'],
  ['whatsapp', 'WhatsApp', 'analytics/whatsapp'],
  ['meetings', 'Meetings', 'analytics/meetings'],
  ['agents', 'Agents', 'analytics/agents'],
  ['usage', 'Model costs', 'analytics/model-usage'],
  ['revenue', 'Revenue', 'analytics/revenue'],
  ['forecast', 'Forecast', 'analytics/forecast'],
  ['attribution', 'Attribution', 'analytics/attribution'],
  ['reports', 'Saved reports', 'analytics/reports'],
  ['builder', 'Report builder', 'analytics/overview'],
  ['history', 'Report history', 'analytics/reports'],
  ['exports', 'Exports', 'analytics/reports'],
  ['schedules', 'Schedules', 'analytics/schedules'],
  ['quality', 'Data quality', 'analytics/data-quality'],
  ['operations', 'Operations', 'analytics/operations'],
];

export default function AnalyticsDesk({ permissions = [], notify, onNavigate }) {
  const [section, setSection] = useState('overview');
  const [timeZone, setTimeZone] = useState('Asia/Kolkata');
  const [bundle, setBundle] = useState(null);
  const [reports, setReports] = useState({ items: [], total: 0 });
  const [schedules, setSchedules] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [name, setName] = useState('Weekly preparation');
  const [selected, setSelected] = useState(['crm.active_leads', 'crm.qualified_leads']);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const current = SECTIONS.find((row) => row[0] === section) ?? SECTIONS[0];
  const bounds = { ...dateBounds(), timeZone };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const request = section === 'schedules'
      ? managementRequest('analytics/schedules', { page, pageSize }).then((next) => { if (!cancelled) setSchedules(next); return null; })
      : current[2] === 'analytics/reports'
        ? managementRequest('analytics/reports', { page, pageSize, sortBy: 'updatedAt', sortDirection: 'desc' }).then((next) => { if (!cancelled) setReports(next); return null; })
        : managementRequest(current[2], bounds).then((next) => { if (!cancelled) setBundle(next); return next; });
    request.then(() => { if (!cancelled) setError(''); }).catch((reason) => { if (!cancelled) setError(reason.message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [section, timeZone, page, pageSize, reloadKey]);

  async function saveReport() {
    const saved = await managementRequest('analytics/reports/save', { ...bounds, name, metrics: selected, grain: 'day', groupBy: null });
    notify?.(`Report saved. Version ${saved.version}.`);
    setSection('reports');
  }

  return (
    <ManagementPageLayout>
      <ManagementPageHeader title="Analytics" description="Counts come from stored records. Missing external evidence stays unavailable." />
      <div className="filter-row" role="group" aria-label="Analytics sections">
        {SECTIONS.map(([id, label]) => <button key={id} className={`filter-pill ${section === id ? 'chosen' : ''}`} onClick={() => setSection(id)}>{label}</button>)}
      </div>
      <label>Time zone <select aria-label="Time zone" value={timeZone} onChange={(event) => setTimeZone(event.target.value)}><option>Asia/Kolkata</option><option>America/New_York</option><option>Europe/London</option><option>UTC</option></select></label>
      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}
      {!loading && !error && bundle && current[2] !== 'analytics/reports' && <MetricTable bundle={bundle} section={section} onNavigate={onNavigate} />}
      {section === 'builder' && (
        <form onSubmit={(event) => { event.preventDefault(); saveReport().catch((reason) => setError(reason.message)); }}>
          <label>Report name <input aria-label="Report name" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label><input type="checkbox" checked={selected.includes('crm.active_leads')} onChange={() => toggle(setSelected, 'crm.active_leads')} /> Active leads</label>
          <label><input type="checkbox" checked={selected.includes('campaign.simulations')} onChange={() => toggle(setSelected, 'campaign.simulations')} /> Simulations</label>
          <button type="submit">Save report</button>
        </form>
      )}
      {section === 'revenue' && permissions.includes('analytics.revenue.manage') && <OpportunityForm notify={notify} onError={setError} />}
      {!loading && !error && ['reports', 'history', 'exports', 'schedules'].includes(section) && (
        <AnalyticsReports
          mode={section}
          reports={reports.items || []}
          schedules={schedules.items || []}
          page={page}
          pageSize={pageSize}
          total={section === 'schedules' ? schedules.total : reports.total}
          canManage={permissions.includes('analytics.reports.manage')}
          timeZone={timeZone}
          notify={notify}
          onError={setError}
          onReload={() => setReloadKey((value) => value + 1)}
          onPage={setPage}
          onPageSize={(size) => { setPageSize(size); setPage(1); }}
        />
      )}
    </ManagementPageLayout>
  );
}

function MetricTable({ bundle, section, onNavigate }) {
  const rows = (bundle.metrics ?? []).filter((metric) => section === 'overview' || section === 'executive' || metric.key.startsWith(prefix(section)));
  return (
    <div>
      <div className="table-wrap">
      <table>
        <caption>{section} metrics</caption>
        <thead><tr><th>Metric</th><th>Status</th><th>Value</th><th>Meaning</th></tr></thead>
        <tbody>
          {rows.map((metric) => <tr key={metric.key}><td>{metric.key}</td><td>{metric.status}</td><td>{metric.value ?? 'Unavailable'}</td><td>{metric.note}</td></tr>)}
        </tbody>
      </table>
      </div>
      {section === 'funnel' && (
        <table>
          <caption>Current stage population. This is not a cohort conversion.</caption>
          <thead><tr><th>Stage</th><th>Current population</th><th>Recorded entries in range</th></tr></thead>
          <tbody>
            {(bundle.funnel ?? []).map((stage) => <tr key={stage.stage}><td>{stage.stage}</td><td>{stage.population}</td><td>{stage.entries}</td></tr>)}
            {(bundle.funnel ?? []).length === 0 && <tr><td colSpan={3}>No current stage population.</td></tr>}
          </tbody>
        </table>
      )}
      {bundle.conversion && section === 'funnel' && <p>Conversion {bundle.conversion.status}. {bundle.conversion.note}</p>}
      {section === 'leads' && (bundle.groups ?? []).length > 0 && (
        <table>
          <caption>Lead groupings. Counts below five are labeled suppressed.</caption>
          <thead><tr><th>Dimension</th><th>Key</th><th>Count</th><th>Status</th></tr></thead>
          <tbody>{bundle.groups.map((row) => <tr key={`${row.dimension}-${row.key}-${row.count}`}><td>{row.dimension}</td><td>{row.key}</td><td>{row.count}</td><td>{row.status}</td></tr>)}</tbody>
        </table>
      )}
      {section === 'attribution' && <p>Attribution status ATTRIBUTION_UNKNOWN unless a person confirmed a direct link.</p>}
      {(bundle.currencies ?? []).map((row) => <p key={row.currency}>{row.currency} pipeline {row.pipelineMinor} forecast {row.forecastMinor} won {row.wonMinor}. Recognized revenue is unavailable.</p>)}
      {(bundle.limitations ?? []).map((line) => <p key={line}>{line}</p>)}
      <div className="actions">
        <button type="button" onClick={() => onNavigate?.('leads')}>Open leads</button>
        <button type="button" onClick={() => onNavigate?.('campaigns')}>Open campaigns</button>
        <button type="button" onClick={() => onNavigate?.('control')}>Open agent control</button>
      </div>
    </div>
  );
}

function OpportunityForm({ notify, onError }) {
  const [name, setName] = useState('North expansion');
  const [currency, setCurrency] = useState('USD');
  const [amount, setAmount] = useState('10000');
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      managementRequest('analytics/opportunities', { name, currency, amountMinor: Number(amount), probabilityBps: 2500, stage: 'OPEN' })
        .then(() => notify?.('Opportunity saved. This is pipeline value, not recognized revenue.'))
        .catch((reason) => onError(reason.message));
    }}>
      <label>Opportunity <input aria-label="Opportunity name" value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>Currency <input aria-label="Currency" value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} /></label>
      <label>Amount in minor units <input aria-label="Amount minor" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <button type="submit">Save opportunity</button>
    </form>
  );
}

function prefix(section) {
  if (section === 'email') return 'email.';
  if (section === 'whatsapp') return 'whatsapp.';
  if (section === 'usage') return 'usage.';
  if (section === 'quality') return 'quality.';
  if (section === 'campaigns') return 'campaign.';
  if (section === 'meetings') return 'meetings.';
  if (section === 'agents') return 'agents.';
  if (section === 'revenue' || section === 'forecast') return 'revenue.';
  return '';
}

function toggle(setSelected, key) {
  setSelected((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);
}

function dateBounds() {
  const today = new Date();
  const start = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const end = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const day = (value) => value.toISOString().slice(0, 10);
  return { from: day(start), to: day(end) };
}
