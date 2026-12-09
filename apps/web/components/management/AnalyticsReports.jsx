'use client';
import React, { useState } from 'react';
import { managementRequest } from '../../lib/auth-client';
import { EmptyState, PaginationControls, StatusBadge } from './kit';

export default function AnalyticsReports({ mode, reports, schedules, page, pageSize, total, canManage, timeZone, notify, onError, onReload, onPage, onPageSize }) {
  const [versions, setVersions] = useState([]);
  const rows = mode === 'schedules' ? schedules : reports;
  if (!rows.length) return <EmptyState title={mode === 'schedules' ? 'No schedules yet.' : 'No saved reports yet.'} />;
  return (
    <div>
      <label>Page size
        <select aria-label="Report page size" value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))}>
          {[10, 25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <table>
        <caption>{mode === 'schedules' ? 'Report schedules. Generation does not send email.' : 'Saved reports'}</caption>
        <thead><tr><th>Name</th><th>Status</th><th>Detail</th><th>Actions</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.name || row.cadence}</td>
              <td><StatusBadge>{row.state || row.status}</StatusBadge></td>
              <td>{mode === 'schedules' ? `${row.cadence} next ${row.nextRunAt}` : `revision ${row.revision}`}</td>
              <td>
                {mode !== 'schedules' && canManage && <button type="button" onClick={() => act(() => managementRequest('analytics/reports/clone', { reportId: row.id }), 'Report cloned.', onError, notify, onReload)}>Clone</button>}
                {mode !== 'schedules' && canManage && row.state !== 'ARCHIVED' && <button type="button" onClick={() => act(() => managementRequest('analytics/reports/archive', { reportId: row.id }), 'Report archived. Past runs stay stored.', onError, notify, onReload)}>Archive</button>}
                {mode !== 'schedules' && <button type="button" onClick={() => managementRequest('analytics/reports/versions', { reportId: row.id }).then(setVersions).catch((reason) => onError(reason.message))}>Versions</button>}
                {mode === 'exports' && <button type="button" onClick={() => act(() => managementRequest('analytics/exports', { reportId: row.id, idempotencyKey: `${row.id}-browser` }), 'Export is ready inside SalesOS. Nothing was emailed.', onError, notify, onReload)}>Export CSV</button>}
                {mode === 'reports' && canManage && <button type="button" onClick={() => act(() => managementRequest('analytics/schedules/save', { reportId: row.id, cadence: 'DAILY', timeZone, localHour: 8 }), 'Daily schedule saved. It will not send email.', onError, notify, onReload)}>Schedule daily</button>}
                {mode === 'schedules' && canManage && <button type="button" onClick={() => act(() => managementRequest('analytics/schedules/run', { scheduleId: row.id, idempotencyKey: `${row.id}-manual` }), 'Scheduled report generated inside SalesOS.', onError, notify, onReload)}>Run now</button>}
                {mode === 'schedules' && canManage && row.status === 'ACTIVE' && <button type="button" onClick={() => act(() => managementRequest('analytics/schedules/update', { scheduleId: row.id, status: 'PAUSED' }), 'Schedule paused.', onError, notify, onReload)}>Pause</button>}
                {mode === 'schedules' && canManage && row.status === 'PAUSED' && <button type="button" onClick={() => act(() => managementRequest('analytics/schedules/update', { scheduleId: row.id, status: 'ACTIVE' }), 'Schedule resumed.', onError, notify, onReload)}>Resume</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <PaginationControls page={page} pageSize={pageSize} total={total} onPage={onPage} />
      {versions.length > 0 && (
        <table>
          <caption>Report versions. A new version does not rewrite an older result.</caption>
          <tbody>{versions.map((version) => <tr key={version.version}><td>Version {version.version}</td><td>{version.createdAt}</td></tr>)}</tbody>
        </table>
      )}
    </div>
  );
}

function act(request, message, onError, notify, onReload) {
  Promise.resolve(request()).then(() => { notify?.(message); onReload(); }).catch((reason) => onError(reason.message));
}
