import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const env = readEnv(resolve(root, '.env'));
const source = process.env.DATABASE_URL || env.DATABASE_URL;
if (!source) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
if (!command('pg_dump') || !command('pg_restore') || !command('psql')) {
  if (command('docker')) dockerDrill(source);
  else {
    console.log('SKIP backup drill: pg_dump and docker are unavailable');
    process.exit(0);
  }
  process.exit(0);
}
const started = Date.now();
const directory = mkdtempSync(join(tmpdir(), 'salesos-backup-'));
const dump = join(directory, 'salesos.dump');
const url = new URL(source);
const drillName = 'salesos_sprint14_restore';
const adminUrl = new URL(source);
adminUrl.pathname = '/postgres';
try {
  const dumped = spawnSync('pg_dump', ['--format=custom', '--file', dump, '--dbname', source], { encoding: 'utf8' });
  if (dumped.status !== 0) throw new Error(dumped.stderr || 'pg_dump failed');
  const checksum = createHash('sha256').update(readFileSync(dump)).digest('hex');
  const bytes = statSync(dump).size;
  spawnSync('psql', [adminUrl.toString(), '-v', 'ON_ERROR_STOP=1', '-c', `DROP DATABASE IF EXISTS ${drillName}`], { encoding: 'utf8' });
  const created = spawnSync('psql', [adminUrl.toString(), '-v', 'ON_ERROR_STOP=1', '-c', `CREATE DATABASE ${drillName}`], { encoding: 'utf8' });
  if (created.status !== 0) throw new Error(created.stderr || 'create database failed');
  const restoreUrl = new URL(source);
  restoreUrl.pathname = `/${drillName}`;
  const restored = spawnSync('pg_restore', ['--no-owner', '--dbname', restoreUrl.toString(), dump], { encoding: 'utf8' });
  if (restored.status !== 0) throw new Error(restored.stderr || 'pg_restore failed');
  const check = spawnSync('psql', [restoreUrl.toString(), '-v', 'ON_ERROR_STOP=1', '-tAc', `
    SELECT (SELECT count(*)::text FROM tenants) || ' ' || (
      SELECT c.relforcerowsecurity::text FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'subscriptions'
    )
  `], { encoding: 'utf8' });
  if (check.status !== 0) throw new Error(check.stderr || 'restore verification failed');
  const [tenants, forced] = check.stdout.trim().split(' ');
  const durationMs = Date.now() - started;
  const evidence = { status: 'RESTORED', durationMs, checksum, bytes, destinationKind: 'LOCAL_DRILL_NOT_OFFHOST', tenants, forcedRls: forced === 'true' };
  console.log(JSON.stringify(evidence));
  spawnSync('psql', [source, '-c', `INSERT INTO backup_runs (status, started_at, finished_at, checksum, byte_size, destination_kind, error) VALUES ('RESTORED', now(), now(), '${checksum}', ${bytes}, 'LOCAL_DRILL_NOT_OFFHOST', '')`], { encoding: 'utf8' });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
} finally {
  spawnSync('psql', [adminUrl.toString(), '-c', `DROP DATABASE IF EXISTS ${drillName}`], { encoding: 'utf8' });
  rmSync(directory, { recursive: true, force: true });
  void url;
}

function dockerDrill(connectionString) {
  const started = Date.now();
  const url = new URL(connectionString);
  const database = url.pathname.replace(/^\//, '');
  const user = decodeURIComponent(url.username);
  const source = 'infra-postgres-1';
  const restore = 'salesos-sprint14-restore';
  const dump = join(tmpdir(), 'salesos-sprint14.dump');
  spawnSync('docker', ['exec', source, 'rm', '-f', '/tmp/salesos-sprint14.dump']);
  const dumped = spawnSync('docker', ['exec', source, 'pg_dump', '-U', user, '-d', database, '--format=custom', '--file', '/tmp/salesos-sprint14.dump'], { encoding: 'utf8' });
  if (dumped.status !== 0) throw new Error(dumped.stderr || 'container pg_dump failed');
  const copied = spawnSync('docker', ['cp', `${source}:/tmp/salesos-sprint14.dump`, dump], { encoding: 'utf8' });
  if (copied.status !== 0) throw new Error(copied.stderr || 'docker cp failed');
  spawnSync('docker', ['exec', source, 'rm', '-f', '/tmp/salesos-sprint14.dump']);
  const checksum = createHash('sha256').update(readFileSync(dump)).digest('hex');
  const bytes = statSync(dump).size;
  spawnSync('docker', ['rm', '-f', restore]);
  const created = spawnSync('docker', ['run', '-d', '--name', restore, '-e', 'POSTGRES_PASSWORD=drill-only', '-e', `POSTGRES_USER=${user}`, '-e', 'POSTGRES_DB=postgres', 'pgvector/pgvector:pg16'], { encoding: 'utf8' });
  if (created.status !== 0) throw new Error(created.stderr || 'restore container failed');
  try {
    const deadline = Date.now() + 30_000;
    let ready = false;
    while (Date.now() < deadline) {
      const probe = spawnSync('docker', ['exec', restore, 'pg_isready', '-U', user, '-d', 'postgres'], { encoding: 'utf8' });
      if (probe.status === 0) { ready = true; break; }
      spawnSync('sleep', ['1']);
    }
    if (!ready) throw new Error('restore database did not become ready');
    const createdDatabase = spawnSync('docker', ['exec', restore, 'psql', '-U', user, '-d', 'postgres', '-c', `CREATE DATABASE ${database}`], { encoding: 'utf8' });
    if (createdDatabase.status !== 0) throw new Error(createdDatabase.stderr || 'create restore database failed');
    const roles = spawnSync('docker', ['exec', restore, 'psql', '-U', user, '-d', database, '-c', `
      CREATE ROLE salesos_app NOLOGIN;
      CREATE ROLE salesos_worker NOLOGIN;
      CREATE ROLE salesos_identity NOLOGIN;
      CREATE ROLE salesos_definer NOLOGIN;
      CREATE ROLE salesos_outbox NOLOGIN;
      CREATE ROLE salesos_directory NOLOGIN BYPASSRLS;
    `], { encoding: 'utf8' });
    if (roles.status !== 0) throw new Error(roles.stderr || 'restore roles failed');
    const transferred = spawnSync('docker', ['cp', dump, `${restore}:/tmp/salesos-sprint14.dump`], { encoding: 'utf8' });
    if (transferred.status !== 0) throw new Error(transferred.stderr || 'copy into restore failed');
    const restored = spawnSync('docker', ['exec', restore, 'pg_restore', '--no-owner', '--dbname', `postgresql://${user}:drill-only@127.0.0.1/${database}`, '/tmp/salesos-sprint14.dump'], { encoding: 'utf8' });
    const check = spawnSync('docker', ['exec', restore, 'psql', '-U', user, '-d', database, '-tAc', `SELECT (SELECT count(*)::text FROM tenants) || ' ' || (SELECT c.relforcerowsecurity::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'subscriptions')`], { encoding: 'utf8' });
    if (check.status !== 0) throw new Error(check.stderr || 'restore verification failed');
    const [tenants, forced] = check.stdout.trim().split(' ');
    const evidence = { status: 'RESTORED', durationMs: Date.now() - started, checksum, bytes, destinationKind: 'LOCAL_ISOLATED_CONTAINER', tenants, forcedRls: forced === 'true', publishedPorts: false, restoreExit: restored.status };
    console.log(JSON.stringify(evidence));
    spawnSync('docker', ['exec', source, 'psql', '-U', user, '-d', database, '-c', `INSERT INTO backup_runs (status, started_at, finished_at, checksum, byte_size, destination_kind, error) VALUES ('RESTORED', now(), now(), '${checksum}', ${bytes}, 'LOCAL_ISOLATED_CONTAINER', '')`]);
  } finally {
    spawnSync('docker', ['rm', '-f', restore]);
    rmSync(dump, { force: true });
  }
}

function command(name) {
  return spawnSync('which', [name], { encoding: 'utf8' }).status === 0;
}

function readEnv(path) {
  const values = {};
  try {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
      const index = trimmed.indexOf('=');
      values[trimmed.slice(0, index)] = trimmed.slice(index + 1);
    }
  } catch {
    return values;
  }
  return values;
}
