'use client';
import React, { useEffect, useRef, useState } from 'react';
import { completeOidc, confirmMfa, enrollMfa, linkOidc, listOrganizations, managementRequest, revokeSession, startOidc } from '../../lib/auth-client';

const TITLES = {
  preferences: 'Preferences',
  security: 'Security Center',
  sso: 'Enterprise SSO',
  integrations: 'Integration Center',
  webhooks: 'Webhooks',
};

export default function EnterpriseDesk({ page, notify }) {
  const [section, setSection] = useState(page === 'security' ? 'overview' : page);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState([]);
  const [oidcLink, setOidcLink] = useState(null);
  const oidcOnce = useRef(false);
  const [form, setForm] = useState({
    displayName: '', timeZone: 'UTC', dateFormat: 'YYYY-MM-DD', timeFormat: '24h', language: 'en', emailOptIn: false,
    mfaRequired: false, ssoOnly: false, provider: 'google', callbackUrl: 'http://127.0.0.1:3000/workspace/integrations',
    code: '', providerKey: 'local', issuer: 'https://sso.salesos.local', clientId: 'salesos-local', clientSecret: '', redirectUri: 'http://127.0.0.1:3000/workspace/sso',
    contactName: '', email: '', currency: 'USD', description: 'Trial subscription', quantity: 1, unitMinor: 100,
    severity: 'LOW', title: '', component: 'api',
  });

  useEffect(() => { setSection(page === 'security' ? 'overview' : page); }, [page]);

  useEffect(() => {
    if (section !== 'sso' || oidcOnce.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const idToken = params.get('id_token');
    const state = params.get('state');
    const nonce = params.get('nonce');
    const subject = params.get('subject');
    if (!idToken || !state || !nonce || !subject) return;
    oidcOnce.current = true;
    window.history.replaceState({}, '', '/workspace/sso');
    completeOidc(state, idToken, nonce).then((result) => {
      if (result.status === 'LINK_REQUIRED') setOidcLink({ providerId: result.providerId, subject });
      else if (result.status === 'MFA_REQUIRED') setError('SSO did not create a session. Finish the authenticator challenge.');
      else setError('');
    }).catch((reason) => setError(reason.message));
  }, [section]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setData(null);
    load(section).then((next) => { if (!cancelled) { setData(next); setError(''); } }).catch((reason) => { if (!cancelled) setError(reason.message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [section]);

  function openSection(next) {
    setSection(next);
    setData(null);
    setError('');
    setLoading(true);
  }

  async function reload() {
    setData(await load(section));
  }

  return (
    <section className="panel" aria-label={TITLES[page] || 'Enterprise'}>
      <h2>{TITLES[page] || 'Enterprise'}</h2>
      <p>Payment collection is off. External email, WhatsApp, and calendar writes stay blocked. Sandbox billing never becomes a verified payment.</p>
      {page === 'security' && (
        <div className="filter-row" role="group" aria-label="Security sections">
          {['overview', 'sessions', 'events', 'mfa', 'billing', 'usage', 'operations', 'platform', 'incidents'].map((id) => (
            <button key={id} className={`filter-pill ${section === id ? 'chosen' : ''}`} onClick={() => openSection(id)}>{id}</button>
          ))}
        </div>
      )}
      {loading && <p role="status">Loading…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && section === 'overview' && data && <Overview data={data} />}
      {!loading && !error && section === 'sessions' && <Sessions rows={data || []} onRevoke={async (id) => { await revokeSession(id); notify?.('Session revoked.'); await reload(); }} />}
      {!loading && !error && section === 'events' && <Events rows={data || []} />}
      {section === 'mfa' && (
        <form onSubmit={async (event) => { event.preventDefault(); try { if (!setup) { setSetup(await enrollMfa()); return; } setCodes((await confirmMfa(form.code)).recoveryCodes); notify?.('MFA enrolled. Store the recovery codes.'); } catch (reason) { setError(reason.message); } }}>
          {setup && <p>Setup key: <code>{setup.setupKey}</code></p>}
          {setup && <p>Authenticator URI: <code>{setup.otpauthUri}</code></p>}
          {setup && <label>Authenticator code <input aria-label="Authenticator code" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} /></label>}
          <button type="submit">{setup ? 'Confirm MFA' : 'Start MFA enrollment'}</button>
          {codes.length > 0 && <ul>{codes.map((code) => <li key={code}>{code}</li>)}</ul>}
        </form>
      )}
      {section === 'preferences' && (
        <form onSubmit={async (event) => { event.preventDefault(); try { await managementRequest('enterprise/preferences/save', { displayName: form.displayName, timeZone: form.timeZone, dateFormat: form.dateFormat, timeFormat: form.timeFormat, language: form.language, emailOptIn: form.emailOptIn }); notify?.('Preferences saved.'); await reload(); } catch (reason) { setError(reason.message); } }}>
          <label>Display name <input aria-label="Display name" value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} /></label>
          <label>Time zone <input aria-label="Time zone" value={form.timeZone} onChange={(event) => setForm({ ...form, timeZone: event.target.value })} /></label>
          <label>Language <input aria-label="Language" value={form.language} onChange={(event) => setForm({ ...form, language: event.target.value })} /></label>
          <label><input type="checkbox" checked={form.emailOptIn} onChange={(event) => setForm({ ...form, emailOptIn: event.target.checked })} /> Email notices</label>
          <button type="submit">Save preferences</button>
          {data && <p>Saved display name: {data.displayName || 'none yet'}</p>}
        </form>
      )}
      {section === 'sso' && (
        <div>
          <p>Microsoft Entra, Google Workspace, and generic OIDC stay unverified until a separate activation. Local test providers can be enabled for this environment only. SAML is not implemented.</p>
          <ul>{(Array.isArray(data) ? data : []).map((row) => <li key={row.providerKey}>{row.displayName} · {row.kind} · {row.status}</li>)}</ul>
          <form onSubmit={async (event) => { event.preventDefault(); try { await managementRequest('enterprise/oidc/save', { providerKey: form.providerKey, kind: 'LOCAL_TEST', displayName: 'Local test provider', issuer: form.issuer, clientId: form.clientId, clientSecret: form.clientSecret, redirectUri: form.redirectUri, discovery: {} }); notify?.('Local test provider saved. The secret is not shown again.'); setForm({ ...form, clientSecret: '' }); await reload(); } catch (reason) { setError(reason.message); } }}>
            <label>Issuer <input aria-label="Issuer" value={form.issuer} onChange={(event) => setForm({ ...form, issuer: event.target.value })} /></label>
            <label>Client ID <input aria-label="Client ID" value={form.clientId} onChange={(event) => setForm({ ...form, clientId: event.target.value })} /></label>
            <label>Client secret <input aria-label="Client secret" type="password" value={form.clientSecret} onChange={(event) => setForm({ ...form, clientSecret: event.target.value })} /></label>
            <label>Redirect URI <input aria-label="Redirect URI" value={form.redirectUri} onChange={(event) => setForm({ ...form, redirectUri: event.target.value })} /></label>
            <button type="submit">Save local test provider</button>
          </form>
          <button type="button" onClick={async () => {
            try {
              const organizations = await listOrganizations();
              const slug = organizations[0]?.slug;
              if (!slug) throw new Error('Organization slug is missing');
              const started = await startOidc(slug, form.providerKey);
              const issuer = new URL(started.issuer);
              const loopback = issuer.hostname === '127.0.0.1' || issuer.hostname === 'localhost';
              if (!loopback) throw new Error('Local test login only redirects to a loopback issuer.');
              const target = new URL('/authorize', issuer.origin);
              target.searchParams.set('state', started.state);
              target.searchParams.set('nonce', started.nonce);
              target.searchParams.set('redirect_uri', started.redirectUri);
              target.searchParams.set('client_id', started.clientId);
              window.location.assign(target.toString());
            } catch (reason) {
              setError(reason.message);
            }
          }}>Start local test login</button>
          {oidcLink && (
            <div>
              <p>SSO response accepted. Link this subject before a session is created: {oidcLink.subject}</p>
              <button type="button" onClick={async () => {
                try {
                  await linkOidc(oidcLink.providerId, oidcLink.subject);
                  notify?.('SSO subject linked.');
                  setOidcLink(null);
                } catch (reason) {
                  setError(reason.message);
                }
              }}>Link this SSO subject</button>
            </div>
          )}
        </div>
      )}
      {section === 'integrations' && <Integrations rows={data || []} form={form} setForm={setForm} notify={notify} reload={reload} setError={setError} />}
      {section === 'webhooks' && <p>Webhook delivery stays not configured. {(Array.isArray(data) ? data : []).map((row) => `${row.provider}: ${row.webhookStatus}`).join(' ') || 'No providers stored.'}</p>}
      {section === 'billing' && <Billing data={data} form={form} setForm={setForm} notify={notify} reload={reload} setError={setError} />}
      {section === 'usage' && <Usage rows={data || []} notify={notify} reload={reload} setError={setError} />}
      {section === 'operations' && data && <Operations data={data} />}
      {section === 'platform' && data && <Platform data={data} />}
      {!loading && section === 'incidents' && <Incidents rows={Array.isArray(data) ? data : []} form={form} setForm={setForm} notify={notify} reload={reload} setError={setError} />}
    </section>
  );
}

function Overview({ data }) {
  return (
    <div>
      <p>Plan {data.subscription?.planCode} · {data.subscription?.status}</p>
      <p>Payment collection enabled: {String(data.paymentCollectionEnabled)} · mode {data.paymentMode}</p>
      <p>External actions authorized: {String(data.externalActionsAuthorized)}</p>
      <ul>{(data.plans || []).map((plan) => <li key={`${plan.code}-${plan.version}`}>{plan.name} · {plan.currency} {plan.priceMinor} minor · SSO {String(plan.entitlements?.['enterprise.sso'])}</li>)}</ul>
    </div>
  );
}

function Sessions({ rows, onRevoke }) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return <p>No active sessions.</p>;
  return <ul>{list.map((row) => <li key={row.id}>{row.userAgent || 'Unknown client'} · {row.current ? 'current' : 'other'} <button type="button" onClick={() => onRevoke(row.id)}>Revoke</button></li>)}</ul>;
}

function Events({ rows }) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return <p>No authentication events yet.</p>;
  return <ul>{list.map((row) => <li key={`${row.action}-${row.createdAt}`}>{row.createdAt} · {row.action} · {row.result}</li>)}</ul>;
}

function Integrations({ rows, form, setForm, notify, reload, setError }) {
  const list = Array.isArray(rows) ? rows : [];
  return (
    <div>
      <ul>{list.map((row) => <li key={row.provider}>{row.provider} · {row.verificationStatus} · enabled {String(row.enabled)}</li>)}</ul>
      <form onSubmit={async (event) => { event.preventDefault(); try { await managementRequest('enterprise/integrations/save', { provider: form.provider, callbackUrl: form.callbackUrl, scopes: ['openid'] }); notify?.('Integration stored as not verified.'); await reload(); } catch (reason) { setError(reason.message); } }}>
        <label>Provider <select aria-label="Provider" value={form.provider} onChange={(event) => setForm({ ...form, provider: event.target.value })}><option>google</option><option>microsoft</option><option>meta-whatsapp</option><option>calendar</option><option>ai</option><option>payments</option><option>webhooks</option></select></label>
        <label>Callback <input aria-label="Callback URL" value={form.callbackUrl} onChange={(event) => setForm({ ...form, callbackUrl: event.target.value })} /></label>
        <button type="submit">Save configuration</button>
      </form>
    </div>
  );
}

function Billing({ data, form, setForm, notify, reload, setError }) {
  return (
    <div>
      <p>Payment collection enabled: false</p>
      {data?.account && <p>Billing contact {data.account.contactName} · {data.account.currency}</p>}
      <ul>{(data?.invoices || []).map((row) => <li key={row.number}>{row.number} · {row.status} · {row.totalMinor} {row.currency}</li>)}</ul>
      <form onSubmit={async (event) => { event.preventDefault(); try { await managementRequest('enterprise/billing/account', { contactName: form.contactName, email: form.email, currency: form.currency, address: { country: 'IN' }, taxProfile: { gstin: '' } }); const invoice = await managementRequest('enterprise/billing/invoices', { description: form.description, quantity: Number(form.quantity), unitMinor: Number(form.unitMinor), currency: form.currency }); notify?.(`Draft invoice ${invoice.number}. No payment collected.`); await reload(); } catch (reason) { setError(reason.message); } }}>
        <label>Contact <input aria-label="Billing contact" value={form.contactName} onChange={(event) => setForm({ ...form, contactName: event.target.value })} /></label>
        <label>Email <input aria-label="Billing email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
        <label>Currency <input aria-label="Currency" value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value.toUpperCase() })} /></label>
        <button type="submit">Save billing account and draft invoice</button>
      </form>
    </div>
  );
}

function Usage({ rows, notify, reload, setError }) {
  const list = Array.isArray(rows) ? rows : [];
  return (
    <div>
      <ul>{list.map((row) => <li key={row.sourceEventId}>{row.dimension} · {row.state} · {row.amount}</li>)}</ul>
      <button type="button" onClick={async () => { try { await managementRequest('enterprise/usage/reserve', { dimension: 'crm.leads', sourceEventId: `ui-${Date.now()}`, amount: 1 }); notify?.('Usage reserved.'); await reload(); } catch (reason) { setError(reason.message); } }}>Reserve one lead unit</button>
    </div>
  );
}

function Operations({ data }) {
  return <div><p>Redis {data.redis}. Queue depth {data.queueDepth ?? 'unavailable'}.</p><ul>{(data.backups || []).map((row) => <li key={row.startedAt}>{row.status} · {row.destinationKind}</li>)}</ul>{!(data.backups || []).length && <p>No backup runs recorded yet.</p>}</div>;
}

function Platform({ data }) {
  return <div><p>Platform operator: {String(data.operator)}</p>{data.operator ? <ul>{data.tenants.map((row) => <li key={row.slug}>{row.name} · {row.status}</li>)}</ul> : <p>Platform administration is limited to authorized operators. Organization membership does not grant it.</p>}</div>;
}

function Incidents({ rows, form, setForm, notify, reload, setError }) {
  return (
    <div>
      <ul>{rows.map((row) => <li key={row.title}>{row.severity} · {row.status} · {row.title}</li>)}</ul>
      <form onSubmit={async (event) => { event.preventDefault(); try { await managementRequest('enterprise/incidents/open', { severity: form.severity, title: form.title, source: 'operator', component: form.component }); notify?.('Incident recorded. No external notification was sent.'); await reload(); } catch (reason) { setError(reason.message); } }}>
        <label>Title <input aria-label="Incident title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
        <button type="submit">Record incident</button>
      </form>
    </div>
  );
}

function load(section) {
  if (section === 'overview') return managementRequest('enterprise/overview');
  if (section === 'sessions') return managementRequest('enterprise/sessions');
  if (section === 'events') return managementRequest('enterprise/events');
  if (section === 'preferences') return managementRequest('enterprise/preferences');
  if (section === 'sso') return managementRequest('enterprise/oidc');
  if (section === 'integrations' || section === 'webhooks') return managementRequest('enterprise/integrations');
  if (section === 'billing') return managementRequest('enterprise/billing');
  if (section === 'usage') return managementRequest('enterprise/usage');
  if (section === 'operations') return managementRequest('enterprise/operations');
  if (section === 'platform') return managementRequest('enterprise/platform/tenants');
  if (section === 'incidents') return managementRequest('enterprise/incidents');
  return Promise.resolve(null);
}
