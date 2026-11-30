import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const GHSA = /GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}/i;

export function validateExceptions(exceptions, today) {
  if (!exceptions || !Array.isArray(exceptions.advisories)) throw new Error('Exception register has no advisories array');
  for (const advisory of exceptions.advisories) {
    if (!advisory.id || !advisory.owner || !advisory.reviewBy || !advisory.reason) {
      throw new Error(`Incomplete exception: ${advisory.id ?? '(missing id)'}`);
    }
    if (advisory.reviewBy < today) throw new Error(`Exception ${advisory.id} expired on ${advisory.reviewBy}`);
  }
  return new Set(exceptions.advisories.map((advisory) => advisory.id));
}

export function collectAdvisoryIds(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) throw new Error('Audit response was not an object');
  if (report.error) {
    const message = typeof report.error === 'string' ? report.error : report.error.message || JSON.stringify(report.error);
    throw new Error(`Audit registry failed: ${message}`);
  }
  if (!report.metadata || typeof report.advisories !== 'object' || report.advisories === null || Array.isArray(report.advisories)) {
    throw new Error('Audit response did not include advisory metadata');
  }
  const found = new Set();
  for (const advisory of Object.values(report.advisories)) {
    const id = advisory?.github_advisory_id || advisory?.id;
    if (typeof id === 'string' && GHSA.test(id)) found.add(id);
  }
  const vulnerabilities = report.vulnerabilities;
  const entries = Array.isArray(vulnerabilities) ? vulnerabilities : vulnerabilities && typeof vulnerabilities === 'object' ? Object.values(vulnerabilities) : [];
  for (const vulnerability of entries) {
    const id = vulnerability?.github_advisory_id || vulnerability?.id;
    if (typeof id === 'string' && GHSA.test(id)) found.add(id);
    for (const via of vulnerability?.via ?? []) {
      const match = typeof via?.url === 'string' ? via.url.match(GHSA) : null;
      if (match) found.add(match[0]);
    }
  }
  return found;
}

export function unreviewedAdvisories(found, allowed) {
  return [...found].filter((id) => !allowed.has(id));
}

function main() {
  const exceptions = JSON.parse(readFileSync(new URL('../docs/security/dependency-exceptions.json', import.meta.url), 'utf8'));
  const today = new Date().toISOString().slice(0, 10);
  let allowed;
  try {
    allowed = validateExceptions(exceptions, today);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }

  let raw = '';
  try {
    raw = execSync('pnpm audit --json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    raw = error.stdout?.toString() ?? '';
    if (!raw.trim()) {
      process.stderr.write(`${error.stderr?.toString() ?? error.message}\n`);
      process.exit(1);
    }
  }

  let report;
  try {
    report = JSON.parse(raw);
  } catch (error) {
    process.stderr.write(`Audit output was not JSON: ${error.message}\n`);
    process.exit(1);
  }

  let found;
  try {
    found = collectAdvisoryIds(report);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
  const unknown = unreviewedAdvisories(found, allowed);
  if (unknown.length) {
    process.stderr.write(`Unreviewed advisories: ${unknown.join(', ')}\n`);
    process.exit(1);
  }
  process.stdout.write(`Audit advisories are covered by the exception list (${found.size}).\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
