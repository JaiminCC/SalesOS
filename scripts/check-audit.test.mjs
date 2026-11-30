import assert from 'node:assert/strict';
import test from 'node:test';
import { collectAdvisoryIds, unreviewedAdvisories, validateExceptions } from './check-audit.mjs';

const today = '2026-11-30';

test('an audit endpoint error is not a clean result', () => {
  assert.throws(
    () => collectAdvisoryIds({ error: { code: 'ERR_PNPM_AUDIT_ENDPOINT_NOT_EXISTS', message: 'missing' } }),
    /Audit registry failed: missing/,
  );
});

test('an empty audit response is not a clean result', () => {
  assert.throws(() => collectAdvisoryIds({}), /did not include advisory metadata/);
});

test('advisory ids are read from the pnpm report and the package vulnerability list', () => {
  const found = collectAdvisoryIds({
    metadata: { vulnerabilities: { high: 1 } },
    advisories: { '1': { github_advisory_id: 'GHSA-7589-6fvf-x4pw' } },
    vulnerabilities: {
      effect: { via: [{ url: 'https://github.com/advisories/GHSA-ggr8-5vv4-36mx' }] },
    },
  });
  assert.deepEqual([...found].sort(), ['GHSA-7589-6fvf-x4pw', 'GHSA-ggr8-5vv4-36mx']);
});

test('a reviewed advisory passes and an unknown advisory does not', () => {
  const allowed = validateExceptions({
    advisories: [{ id: 'GHSA-ggr8-5vv4-36mx', owner: 'Owner', reviewBy: '2026-12-04', reason: 'Tracked' }],
  }, today);
  assert.deepEqual(unreviewedAdvisories(new Set(['GHSA-ggr8-5vv4-36mx']), allowed), []);
  assert.deepEqual(unreviewedAdvisories(new Set(['GHSA-7589-6fvf-x4pw']), allowed), ['GHSA-7589-6fvf-x4pw']);
});

test('an expired exception fails', () => {
  assert.throws(
    () => validateExceptions({ advisories: [{ id: 'GHSA-ggr8-5vv4-36mx', owner: 'Owner', reviewBy: '2026-11-01', reason: 'Tracked' }] }, today),
    /expired on 2026-11-01/,
  );
});
