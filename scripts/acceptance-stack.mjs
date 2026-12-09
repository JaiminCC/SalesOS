import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const composeFile = resolve(root, 'infra/docker-compose.acceptance.yml');
const project = 'salesos-sprint141';
const restoreProject = 'salesos-sprint141-restore';
const origin = 'http://127.0.0.1:18080';
const httpsClient = `
const input = JSON.parse(await new Promise((resolve) => { let data = ''; process.stdin.on('data', (chunk) => data += chunk); process.stdin.on('end', () => resolve(data)); }));
const request = (await import('node:http')).request({
  host: '127.0.0.1', port: 18080, path: input.path, method: input.method,
  headers: { 'content-type': 'application/json', 'x-salesos-csrf': '1', ...(input.cookie ? { cookie: input.cookie } : {}), 'content-length': Buffer.byteLength(input.payload) },
}, (response) => {
  const chunks = [];
  response.on('data', (chunk) => chunks.push(chunk));
  response.on('end', () => process.stdout.write(JSON.stringify({ status: response.statusCode, body: Buffer.concat(chunks).toString('utf8'), headers: response.headers })));
});
request.on('error', () => process.stdout.write(JSON.stringify({ status: 0, body: '', headers: {} })));
request.end(input.payload);
`;
const directory = mkdtempSync(join(tmpdir(), 'salesos-sprint141-'));
const envFile = join(directory, 'acceptance.env');
const results = {};
const secrets = [];

const env = {
  POSTGRES_USER: 'salesos',
  POSTGRES_PASSWORD: token(24),
  POSTGRES_DB: 'salesos',
  REDIS_PASSWORD: token(24),
  SALESOS_APP_PASSWORD: token(24),
  SALESOS_WORKER_PASSWORD: token(24),
  SALESOS_IDENTITY_PASSWORD: token(24),
  DATA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  INTERNAL_JOB_TOKEN: token(24),
  WEB_ORIGIN: origin,
};
for (const value of Object.values(env)) secrets.push(value);
const ownerPassword = token(24);
secrets.push(ownerPassword);
writeFileSync(envFile, Object.entries(env).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', { mode: 0o600 });

try {
  if (!command('docker')) {
    results.docker = 'NOT_EXECUTED';
    finish(0);
  }
  const built = compose(project, ['--profile', 'ingress', 'up', '-d', '--build'], 1_200_000);
  results.imageBuild = built.status === 0 ? 'PASS' : 'FAIL';
  if (built.status !== 0) throw new Error(redact(built.stderr || built.stdout || 'compose up failed'));
  results.images = imageList();
  awaitHealthy();
  results.health = probeStack();
  results.runtime = runtimeSecurity();
  results.application = applicationFlow();
  results.restore = restoreFlow();
  results.failures = failureFlow();
  finish(Object.values(results).some((value) => JSON.stringify(value).includes('FAIL')) ? 1 : 0);
} catch (error) {
  results.error = redact(error instanceof Error ? error.message : 'acceptance failed');
  finish(1);
} finally {
  compose(project, ['--profile', 'ingress', 'down', '-v', '--remove-orphans'], 180_000);
  compose(restoreProject, ['down', '-v', '--remove-orphans'], 180_000);
  spawnSync('docker', ['rm', '-f', 'salesos-sprint141-failpg'], { encoding: 'utf8' });
  spawnSync('docker', ['network', 'rm', 'salesos-sprint141-fail'], { encoding: 'utf8' });
  rmSync(directory, { recursive: true, force: true });
}

function applicationFlow() {
  const email = 'acceptance-owner@example.com';
  const registered = request('/api/v1/auth/register', {
    method: 'POST',
    body: { email, password: ownerPassword, displayName: 'Acceptance Owner', organizationName: 'Acceptance Tenant' },
  });
  if (registered.status < 200 || registered.status >= 300) return { register: `FAIL ${registered.status}` };
  const activated = psql(project, `UPDATE users SET status = 'ACTIVE' WHERE display_name = 'Acceptance Owner'`);
  if (activated.status !== 0) return { activation: 'FAIL' };
  const names = psql(project, `SELECT name FROM tenants ORDER BY name`);
  const tenantNames = names.stdout.split('\n').map((line) => line.trim()).filter((line) => line && line !== 'name' && !line.startsWith('-') && !line.startsWith('('));
  const allowed = new Set(['Acceptance Tenant', 'Northstar Demo', 'Sample Agency']);
  if (tenantNames.some((name) => !allowed.has(name))) return { dataSource: 'FAIL unexpected tenant names', tenantNames };
  const login = request('/api/v1/auth/login', { method: 'POST', body: { email, password: ownerPassword, remember: false } });
  if (login.status !== 200 || !login.cookie) return { login: `FAIL ${login.status}` };
  const me = request('/api/v1/auth/me', { cookie: login.cookie });
  const overview = request('/api/v1/management/enterprise/overview', { method: 'POST', cookie: login.cookie, body: {} });
  const analytics = request('/api/v1/management/analytics/overview', {
    method: 'POST',
    cookie: login.cookie,
    body: { from: '2026-12-01', to: '2026-12-09', timeZone: 'UTC' },
  });
  const report = request('/api/v1/management/analytics/reports/save', {
    method: 'POST',
    cookie: login.cookie,
    body: { name: 'Acceptance report', from: '2026-12-01', to: '2026-12-09', timeZone: 'UTC', metrics: ['crm.active_leads'], grain: 'day' },
  });
  const account = request('/api/v1/management/enterprise/billing/account', {
    method: 'POST',
    cookie: login.cookie,
    body: { contactName: 'Acceptance Owner', email, currency: 'USD', address: { country: 'IN' }, taxProfile: { gstin: '' } },
  });
  const localSso = request('/api/v1/management/enterprise/oidc/save', {
    method: 'POST',
    cookie: login.cookie,
    body: {
      providerKey: 'local', kind: 'LOCAL_TEST', displayName: 'Local', issuer: 'https://issuer.example',
      clientId: 'client', clientSecret: 'local-test-secret', redirectUri: 'https://app.example/callback', discovery: {},
    },
  });
  const preference = request('/api/v1/management/enterprise/preferences/save', {
    method: 'POST',
    cookie: login.cookie,
    body: { displayName: 'Acceptance Owner', timeZone: 'UTC', dateFormat: 'YYYY-MM-DD', timeFormat: '24h', language: 'en', emailOptIn: false },
  });
  const draft = request('/api/v1/management/enterprise/billing/invoices', {
    method: 'POST',
    cookie: login.cookie,
    body: { description: 'Acceptance draft', quantity: 1, unitMinor: 100, currency: 'USD' },
  });
  const invoiceId = draft.json?.data?.id;
  const issued = invoiceId
    ? request('/api/v1/management/enterprise/billing/invoices/issue', { method: 'POST', cookie: login.cookie, body: { invoiceId } })
    : { status: 0 };
  const forged = invoiceId
    ? request('/api/v1/management/enterprise/billing/sandbox', {
      method: 'POST',
      cookie: login.cookie,
      body: { invoiceId, providerEventId: 'forged', amountMinor: 100, currency: 'USD', claimedStatus: 'PAYMENT_PENDING', signature: '00' },
    })
    : { status: 0 };
  const paidClaim = invoiceId
    ? request('/api/v1/management/enterprise/billing/sandbox', {
      method: 'POST',
      cookie: login.cookie,
      body: { invoiceId, providerEventId: 'paid-claim', amountMinor: 100, currency: 'USD', claimedStatus: 'PAID_VERIFIED', signature: signSandbox(invoiceId, 'paid-claim', 100, 'USD', 'PAID_VERIFIED') },
    })
    : { status: 0 };
  const sandbox = invoiceId
    ? request('/api/v1/management/enterprise/billing/sandbox', {
      method: 'POST',
      cookie: login.cookie,
      body: { invoiceId, providerEventId: 'sandbox-1', amountMinor: 100, currency: 'USD', claimedStatus: 'PAYMENT_PENDING', signature: signSandbox(invoiceId, 'sandbox-1', 100, 'USD', 'PAYMENT_PENDING') },
    })
    : { status: 0 };
  const duplicate = request('/api/v1/management/enterprise/usage/reserve', {
    method: 'POST',
    cookie: login.cookie,
    body: { dimension: 'crm.leads', sourceEventId: 'acceptance-meter', amount: 1 },
  });
  const duplicateAgain = request('/api/v1/management/enterprise/usage/reserve', {
    method: 'POST',
    cookie: login.cookie,
    body: { dimension: 'crm.leads', sourceEventId: 'acceptance-meter', amount: 1 },
  });
  const platform = request('/api/v1/management/enterprise/platform/tenants', { method: 'POST', cookie: login.cookie, body: {} });
  const billing = request('/api/v1/management/enterprise/billing', { method: 'POST', cookie: login.cookie, body: {} });
  const organizationId = me.json?.data?.organizationId;
  const job = organizationId ? insertPing(project, organizationId, 'acceptance-ping') : { status: 1 };
  const processed = job.status === 0 ? waitForStatus(project, 'acceptance-ping', 'SUCCEEDED') : 'NOT_EXECUTED';
  return {
    dataSource: tenantNames,
    login: login.status,
    me: me.status,
    overview: overview.status,
    analytics: analytics.status,
    report: report.status,
    billingAccount: account.status,
    draft: draft.status,
    localSsoInProduction: localSso.status,
    preference: preference.status,
    forgedPayment: forged.status,
    paidClaim: paidClaim.status,
    sandbox: sandbox.json?.data?.status ?? sandbox.status,
    issued: issued.status,
    duplicateMeter: duplicate.status === 200 && duplicateAgain.json?.data?.duplicate === true,
    platformOperator: platform.json?.data?.operator === true,
    platformTenantCount: platform.json?.data?.tenants?.length ?? null,
    invoiceStatuses: (billing.json?.data?.invoices ?? []).map((row) => row.status),
    paymentStatuses: (billing.json?.data?.payments ?? []).map((row) => row.status),
    workerJob: processed,
  };
}

function restoreFlow() {
  const dump = psqlDump(project);
  const encrypted = encrypt(dump);
  const checksum = createHash('sha256').update(encrypted.ciphertext).digest('hex');
  const started = compose(restoreProject, ['up', '-d', '--no-build', 'postgres', 'redis'], 180_000);
  if (started.status !== 0) return { status: 'FAIL', step: 'restore postgres' };
  waitCompose(restoreProject, 'postgres');
  createRoles(restoreProject);
  const restored = psqlRestore(restoreProject, decrypt(encrypted));
  const restoreError = restored.status === 0 ? '' : redact(Buffer.from(restored.stderr || '').toString('utf8')).slice(0, 500);
  const names = psql(restoreProject, `SELECT name FROM tenants ORDER BY name`);
  const forced = psql(restoreProject, `SELECT relforcerowsecurity FROM pg_class WHERE relname = 'subscriptions'`);
  const migrations = psql(restoreProject, `SELECT count(*) FROM _prisma_migrations`);
  const booted = compose(restoreProject, ['up', '-d', '--no-build', 'api', 'worker'], 180_000);
  if (booted.status !== 0) return { status: 'FAIL', step: 'restored api', checksum };
  const ready = waitReady(restoreProject);
  const login = ready.ok ? loginInside(restoreProject, true) : { status: 0 };
  const organization = psql(restoreProject, `SELECT id FROM tenants WHERE name = 'Acceptance Tenant'`);
  const organizationId = compact(organization.stdout).find((line) => /^[0-9a-f-]{36}$/i.test(line));
  const subscription = psql(restoreProject, `SELECT status FROM subscriptions WHERE tenant_id = '${organizationId || '00000000-0000-0000-0000-000000000000'}'`);
  const reports = psql(restoreProject, `SELECT count(*) FROM analytics_saved_reports WHERE tenant_id = '${organizationId || '00000000-0000-0000-0000-000000000000'}' AND name = 'Acceptance report'`);
  const hidden = organizationId
    ? psql(restoreProject, `BEGIN; SET LOCAL ROLE salesos_app; SELECT count(*) FROM subscriptions; COMMIT;`)
    : { stdout: '' };
  const visible = organizationId
    ? psql(restoreProject, `BEGIN; SET LOCAL ROLE salesos_app; SELECT set_config('app.tenant_id', '${organizationId}', true); SELECT count(*) FROM subscriptions; COMMIT;`)
    : { stdout: '' };
  const workerLogs = redact(compose(restoreProject, ['logs', 'worker', '--no-color', '--tail', '40'], 30_000).stdout || '');
  const job = organizationId ? insertPing(restoreProject, organizationId, 'restore-ping') : { status: 1 };
  const processed = job.status === 0 ? waitForStatus(restoreProject, 'restore-ping', 'SUCCEEDED') : 'NOT_EXECUTED';
  const invoiceStatuses = login.invoiceStatuses || [];
  const paymentStatuses = login.paymentStatuses || [];
  const passed = restored.status === 0
    && ready.ok
    && login.status === 200
    && login.me === 200
    && login.preference === 200
    && login.billing === 200
    && login.analytics === 200
    && invoiceStatuses.includes('PAYMENT_PENDING')
    && paymentStatuses.includes('SANDBOX_RECORDED')
    && !invoiceStatuses.includes('PAID_VERIFIED')
    && compact(subscription.stdout).includes('TRIALING')
    && numericLines(reports.stdout).includes('1')
    && numericLines(hidden.stdout).join(',') === '0'
    && numericLines(visible.stdout).includes('1')
    && workerLogs.includes('worker started')
    && workerLogs.includes('"postgres":"up"')
    && workerLogs.includes('"redis":"up"')
    && processed === 'PASS';
  return {
    status: passed ? 'PASS' : 'FAIL',
    checksum,
    encryptedBytes: encrypted.ciphertext.length,
    restoreExit: restored.status,
    restoreError,
    tenantNames: compact(names.stdout),
    forcedRls: compact(forced.stdout),
    migrations: compact(migrations.stdout),
    ready: ready.status,
    login: login.status,
    me: login.me,
    preference: login.preference ?? 0,
    billing: login.billing ?? 0,
    analytics: login.analytics ?? 0,
    invoiceStatuses,
    paymentStatuses,
    subscription: compact(subscription.stdout),
    savedReports: compact(reports.stdout),
    hiddenSubscriptions: compact(hidden.stdout),
    visibleSubscriptions: compact(visible.stdout),
    workerStarted: workerLogs.includes('worker started'),
    workerPostgres: workerLogs.includes('"postgres":"up"'),
    workerRedis: workerLogs.includes('"redis":"up"'),
    workerJob: processed,
  };
}

function failureFlow() {
  const output = {};
  output.apiRestart = restartAndReady('api');
  output.redisOutage = outage('redis');
  output.postgresOutage = outage('postgres');
  const organization = psql(project, `SELECT id FROM tenants WHERE name = 'Acceptance Tenant'`);
  const organizationId = compact(organization.stdout).find((line) => /^[0-9a-f-]{36}$/i.test(line));
  spawnSync('docker', ['kill', '--signal', 'SIGKILL', containerId(project, 'worker')], { encoding: 'utf8' });
  if (organizationId) insertPing(project, organizationId, 'acceptance-kill');
  compose(project, ['up', '-d', '--no-build', 'worker'], 120_000);
  output.workerSigkill = organizationId ? waitForStatus(project, 'acceptance-kill', 'SUCCEEDED') : 'NOT_EXECUTED';
  output.invalidSecret = invalidSecret();
  output.failedMigration = failedMigration();
  const suspended = psql(project, `UPDATE tenants SET status = 'SUSPENDED' WHERE name = 'Acceptance Tenant'`);
  const blocked = suspended.status === 0
    ? request('/api/v1/auth/login', { method: 'POST', body: { email: 'acceptance-owner@example.com', password: ownerPassword, remember: false } })
    : { status: 0 };
  output.suspendedLogin = blocked.status;
  psql(project, `UPDATE tenants SET status = 'ACTIVE' WHERE name = 'Acceptance Tenant'`);
  return output;
}

function probeStack() {
  const live = request('/health/live');
  const ready = request('/health/ready');
  const web = request('/');
  const logs = compose(project, ['logs', 'worker', '--no-color', '--tail', '40'], 30_000);
  return {
    live: live.status,
    ready: ready.status,
    web: web.status,
    workerStarted: redact(logs.stdout).includes('worker started'),
    workerPostgres: redact(logs.stdout).includes('"postgres":"up"'),
    workerRedis: redact(logs.stdout).includes('"redis":"up"'),
  };
}

function runtimeSecurity() {
  const apiUser = spawnSync('docker', ['exec', containerId(project, 'api'), 'id', '-u'], { encoding: 'utf8' });
  const workerUser = spawnSync('docker', ['exec', containerId(project, 'worker'), 'id', '-u'], { encoding: 'utf8' });
  const webUser = spawnSync('docker', ['exec', containerId(project, 'web'), 'id', '-u'], { encoding: 'utf8' });
  const headers = request('/health/live');
  const appRole = psql(project, `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'salesos_app'`);
  const policy = psql(project, `SELECT prosecdef, pg_get_userbyid(proowner) FROM pg_proc WHERE proname = 'tenant_login_policy'`);
  return {
    apiUser: (apiUser.stdout || '').trim(),
    workerUser: (workerUser.stdout || '').trim(),
    webUser: (webUser.stdout || '').trim(),
    postgresPublished: hostPublished(project, 'postgres'),
    redisPublished: hostPublished(project, 'redis'),
    headers: headerNames(headers.rawHeaders),
    appRole: compact(appRole.stdout),
    loginPolicy: compact(policy.stdout),
  };
}

function restartAndReady(service) {
  const restarted = compose(project, ['restart', service], 120_000);
  if (restarted.status !== 0) return 'FAIL';
  const ready = waitHttp('/health/ready', 200);
  return ready ? 'PASS' : 'FAIL';
}

function outage(service) {
  compose(project, ['stop', service], 60_000);
  const down = request('/health/ready');
  compose(project, ['up', '-d', service], 120_000);
  const up = waitHttp('/health/ready', 200);
  return { down: down.status, recovered: up };
}

function invalidSecret() {
  const canary = 'do-not-print-this-password';
  const run = spawnSync('docker', [
    'run', '--rm', '--network', 'none', '--user', 'node', 'salesos-api:sprint141',
  ], {
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      API_HOST: '127.0.0.1',
      API_PORT: '3001',
      DATABASE_URL_APP: `postgresql://salesos_app:${canary}@127.0.0.1:1/salesos`,
      DATABASE_URL_IDENTITY: `postgresql://salesos_identity:${canary}@127.0.0.1:1/salesos`,
      REDIS_URL: 'redis://127.0.0.1:1',
      WEB_ORIGIN: origin,
      INTERNAL_JOB_TOKEN: token(24),
      MAIL_MODE: 'disabled',
    },
  });
  const text = `${run.stdout}\n${run.stderr}`;
  return { exit: run.status, leakedCanary: text.includes(canary) };
}

function failedMigration() {
  spawnSync('docker', ['network', 'create', 'salesos-sprint141-fail'], { encoding: 'utf8' });
  const database = spawnSync('docker', [
    'run', '-d', '--name', 'salesos-sprint141-failpg', '--network', 'salesos-sprint141-fail',
    '-e', 'POSTGRES_PASSWORD=fail-only', '-e', 'POSTGRES_USER=salesos', '-e', 'POSTGRES_DB=salesos', 'postgres:16',
  ], { encoding: 'utf8' });
  if (database.status !== 0) return 'NOT_EXECUTED';
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline) {
    const ready = spawnSync('docker', ['exec', 'salesos-sprint141-failpg', 'pg_isready', '-U', 'salesos'], { encoding: 'utf8' });
    if (ready.status === 0) break;
    spawnSync('sleep', ['1']);
  }
  const migrated = spawnSync('docker', [
    'run', '--rm', '--network', 'salesos-sprint141-fail', '--user', 'node',
    '-e', 'DATABASE_URL=postgresql://salesos:fail-only@salesos-sprint141-failpg:5432/salesos',
    '-e', 'SALESOS_APP_PASSWORD=fail-only-app',
    '-e', 'SALESOS_WORKER_PASSWORD=fail-only-worker',
    '-e', 'SALESOS_IDENTITY_PASSWORD=fail-only-identity',
    '-e', 'DATA_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    'salesos-api:sprint141', 'sh', '-c', 'pnpm --filter @salesos/database role && pnpm --filter @salesos/database migrate',
  ], { encoding: 'utf8' });
  return { exit: migrated.status, failed: migrated.status !== 0 };
}

function insertPing(target, organizationId, key) {
  const id = cryptoRandom();
  return psql(target, `
    INSERT INTO job_executions (tenant_id, id, queue_name, job_name, idempotency_key, status, payload)
    VALUES ('${organizationId}', '${id}', 'foundation', 'foundation.ping', '${key}', 'PENDING', '{}'::jsonb);
    INSERT INTO outbox_events (tenant_id, event_type, aggregate_id, payload, status)
    VALUES ('${organizationId}', 'job.foundation_ping.v1', '${id}', '{}'::jsonb, 'PENDING');
  `);
}

function waitForStatus(target, key, status) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const row = psql(target, `SELECT status FROM job_executions WHERE idempotency_key = '${key}'`);
    if (row.stdout.includes(status)) return 'PASS';
    spawnSync('sleep', ['2']);
  }
  return 'FAIL';
}

function loginInside(target, restored = false) {
  const followUp = restored
    ? `
        const headers = { cookie, 'content-type': 'application/json', 'x-salesos-csrf': '1' };
        const preference = await fetch('http://127.0.0.1:3001/api/v1/management/enterprise/preferences/save', { method: 'POST', headers, body: JSON.stringify({ displayName: 'Restored Owner', timeZone: 'UTC', dateFormat: 'YYYY-MM-DD', timeFormat: '24h', language: 'en', emailOptIn: false }) });
        const billingResponse = await fetch('http://127.0.0.1:3001/api/v1/management/enterprise/billing', { method: 'POST', headers, body: '{}' });
        const billingBody = await billingResponse.json();
        const analytics = await fetch('http://127.0.0.1:3001/api/v1/management/analytics/overview', { method: 'POST', headers, body: JSON.stringify({ from: '2026-12-01', to: '2026-12-09', timeZone: 'UTC' }) });
        console.log(JSON.stringify({ status: response.status, me: me.status, preference: preference.status, billing: billingResponse.status, analytics: analytics.status, invoiceStatuses: (billingBody.data?.invoices || []).map((row) => row.status), paymentStatuses: (billingBody.data?.payments || []).map((row) => row.status) }));
      `
    : 'console.log(JSON.stringify({ status: response.status, me: me.status }));';
  const script = `
    const body = JSON.stringify({ email: 'acceptance-owner@example.com', password: process.env.OWNER_PASSWORD, remember: false });
    fetch('http://127.0.0.1:3001/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-salesos-csrf': '1' }, body })
      .then(async (response) => {
        const cookie = response.headers.get('set-cookie') || '';
        const me = await fetch('http://127.0.0.1:3001/api/v1/auth/me', { headers: { cookie } });
        ${followUp}
      }).catch((error) => { console.log(JSON.stringify({ status: 0, me: 0, error: error.message })); process.exit(1); });
  `;
  const run = spawnSync('docker', [
    'exec', '-e', `OWNER_PASSWORD=${ownerPassword}`, containerId(target, 'api'),
    'node', '-e', script,
  ], { encoding: 'utf8' });
  const parsed = JSON.parse(run.stdout || '{"status":0,"me":0}');
  return parsed;
}

function signSandbox(invoiceId, providerEventId, amount, currency, claimed) {
  const key = createHmac('sha256', Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64')).update('salesos-sandbox-billing-v1').digest();
  return createHmac('sha256', key).update(`${invoiceId}|${providerEventId}|${amount}|${currency}|${claimed}`).digest('hex');
}

function request(path, options = {}) {
  const payload = options.body ? JSON.stringify(options.body) : '';
  const response = spawnSync('node', ['--input-type=module', '-e', httpsClient], {
    encoding: 'utf8',
    input: JSON.stringify({ path, method: options.method ?? 'GET', payload, cookie: options.cookie ?? '' }),
    env: process.env,
  });
  const parsed = JSON.parse(response.stdout || '{"status":0,"body":"","headers":{}}');
  let json = null;
  try { json = JSON.parse(parsed.body); } catch { json = null; }
  return { status: parsed.status, json, cookie: cookieFrom(parsed.headers), rawHeaders: parsed.headers };
}

function hostPublished(target, service) {
  const inspected = spawnSync('docker', ['inspect', '-f', '{{json .NetworkSettings.Ports}}', containerId(target, service)], { encoding: 'utf8' });
  const ports = JSON.parse(inspected.stdout || '{}');
  return Object.values(ports).some((binding) => Array.isArray(binding) && binding.length > 0);
}

function cookieFrom(headers) {
  const raw = headers?.['set-cookie'];
  const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const session = values.find((value) => value.startsWith('salesos_session='));
  return session ? session.split(';')[0] : '';
}

function headerNames(headers) {
  return Object.keys(headers ?? {}).filter((name) => ['x-content-type-options', 'referrer-policy', 'x-frame-options'].includes(name.toLowerCase()));
}

function encrypt(buffer) {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return { ciphertext, key, iv, tag: cipher.getAuthTag() };
}

function decrypt(encrypted) {
  const decipher = createDecipheriv('aes-256-gcm', encrypted.key, encrypted.iv);
  decipher.setAuthTag(encrypted.tag);
  return Buffer.concat([decipher.update(encrypted.ciphertext), decipher.final()]);
}

function psqlDump(target) {
  const run = spawnSync('docker', ['exec', containerId(target, 'postgres'), 'pg_dump', '-U', 'salesos', '-d', 'salesos', '--format=custom'], { encoding: 'buffer' });
  if (run.status !== 0) throw new Error('pg_dump failed');
  return run.stdout;
}

function psqlRestore(target, dump) {
  return spawnSync('docker', ['exec', '-i', containerId(target, 'postgres'), 'pg_restore', '--no-owner', '--exit-on-error', '-U', 'salesos', '-d', 'salesos'], { input: dump });
}

function createRoles(target) {
  const loginRoles = [
    ['salesos_app', env.SALESOS_APP_PASSWORD, 'NOBYPASSRLS'],
    ['salesos_worker', env.SALESOS_WORKER_PASSWORD, 'NOBYPASSRLS'],
    ['salesos_identity', env.SALESOS_IDENTITY_PASSWORD, 'NOBYPASSRLS'],
  ];
  const sql = [
    ...loginRoles.map(([role, password, bypass]) => `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${role}') THEN CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER ${bypass}; ELSE ALTER ROLE ${role} WITH LOGIN PASSWORD '${password}' NOSUPERUSER ${bypass}; END IF; END $$;`),
    `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'salesos_directory') THEN CREATE ROLE salesos_directory NOLOGIN NOSUPERUSER BYPASSRLS; ELSE ALTER ROLE salesos_directory NOLOGIN NOSUPERUSER BYPASSRLS; END IF; END $$;`,
    `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'salesos_definer') THEN CREATE ROLE salesos_definer NOLOGIN NOSUPERUSER NOBYPASSRLS; ELSE ALTER ROLE salesos_definer NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$;`,
    `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'salesos_outbox') THEN CREATE ROLE salesos_outbox NOLOGIN NOSUPERUSER BYPASSRLS; ELSE ALTER ROLE salesos_outbox NOLOGIN NOSUPERUSER BYPASSRLS; END IF; END $$;`,
  ].join('\n');
  const created = psql(target, sql);
  if (created.status !== 0) throw new Error('restore role setup failed');
}

function psql(target, sql) {
  return spawnSync('docker', ['exec', '-i', containerId(target, 'postgres'), 'psql', '-U', 'salesos', '-d', 'salesos', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8' });
}

function containerId(target, service) {
  const run = compose(target, ['ps', '-q', service], 20_000);
  const id = (run.stdout || '').trim().split('\n')[0];
  if (!id) throw new Error(`${target} ${service} container is missing`);
  return id;
}

function awaitHealthy() {
  if (!waitHttp('/health/ready', 200)) throw new Error('primary stack did not become ready');
}

function waitReady(target) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const run = spawnSync('docker', ['exec', containerId(target, 'api'), 'node', '-e', "fetch('http://127.0.0.1:3001/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"], { encoding: 'utf8' });
    if (run.status === 0) return { ok: true, status: 200 };
    spawnSync('sleep', ['2']);
  }
  return { ok: false, status: 0 };
}

function waitHttp(path, expected) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const response = request(path);
    if (response.status === expected) return true;
    spawnSync('sleep', ['2']);
  }
  return false;
}

function waitCompose(target, service) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const run = spawnSync('docker', ['exec', containerId(target, service), 'pg_isready', '-U', 'salesos', '-d', 'salesos'], { encoding: 'utf8' });
    if (run.status === 0) return;
    spawnSync('sleep', ['2']);
  }
  throw new Error(`${target} ${service} was not ready`);
}

function compose(target, args, timeout) {
  return spawnSync('docker', ['compose', '-p', target, '--env-file', envFile, '-f', composeFile, ...args], { cwd: root, encoding: 'utf8', timeout });
}

function imageList() {
  return ['salesos-api:sprint141', 'salesos-worker:sprint141', 'salesos-web:sprint141'].map((name) => {
    const run = spawnSync('docker', ['images', '--format', '{{.Repository}}:{{.Tag}} {{.ID}} {{.Size}}', name], { encoding: 'utf8' });
    return (run.stdout || '').trim() || `${name} MISSING`;
  });
}

function numericLines(text) {
  return compact(text).filter((line) => /^\d+$/.test(line));
}

function compact(text) {
  return text.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('-') && !line.startsWith('(') && line !== 'name' && line !== 'status' && line !== 'count' && line !== 'relforcerowsecurity' && line !== 'prosecdef');
}

function token(length) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return Array.from(randomBytes(length), (value) => alphabet[value % alphabet.length]).join('');
}

function cryptoRandom() {
  const bytes = randomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function command(name) {
  return spawnSync('which', [name], { encoding: 'utf8' }).status === 0;
}

function redact(text) {
  return secrets.filter((secret) => secret.length >= 16).reduce((output, secret) => output.split(secret).join('[redacted]'), text);
}

function finish(code) {
  process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
  process.exitCode = code;
}

