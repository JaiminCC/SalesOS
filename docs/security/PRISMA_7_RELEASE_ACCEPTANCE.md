# Prisma 7 release acceptance

**Date:** 9 December 2026  
**Verdict:** PASS  
**Commit:** not created  
**Sprint 14:** not started

## Versions

| Package | Resolved |
|---|---|
| `prisma` | 7.10.1 |
| `@prisma/client` | 7.10.1 |
| `@prisma/adapter-pg` | 7.10.1 |
| `@prisma/config` | 7.10.1 |
| `deepmerge-ts` | 8.0.2, only version in `pnpm-lock.yaml` |

`@prisma/config@7.10.0` was rejected because it depends on `deepmerge-ts@7.1.5`. Prisma `8.0.0-rc.42` was not installed.

## Gates

| # | Gate | Result |
|---|---|---|
| 1 | Prisma 7 migration complete | PASS. Config, adapter, and client constructor are in place. |
| 2 | Patched deepmerge-ts installed | PASS. 8.0.2. |
| 3 | No vulnerable deepmerge-ts remains | PASS. Lockfile has no 7.x entry. |
| 4 | Audit checker exits 0 | PASS. Public registry, exit 0, `exception list (0)`. |
| 5 | No expired exception | PASS. `advisories` is `[]`. `reviewBy` was not extended. |
| 6 | Clean-database migrations | PASS. Migration probe inside the database suite. |
| 7 | Migration checksums match | PASS. 31 applied rows, 31 files, 0 mismatches. |
| 8 | Required roles work | PASS. App, worker, and identity adapter sessions match those roles. |
| 9 | Forced RLS preserved | PASS. Isolation suite. |
| 10 | Cross-tenant isolation | PASS. Sequential and concurrent transactions. |
| 11 | Prisma queries work | PASS. Database, API, and worker suites. |
| 12 | API starts | PASS. Listening, live 200, ready 200. |
| 13 | Worker starts | PASS. `worker started`, then `worker stopped` after SIGTERM. |
| 14 | Unit and integration tests | PASS. Counts below. |
| 15 | SIGKILL suites | PASS. Included in the worker 37. |
| 16 | BullMQ recovery | PASS. Included in the worker 37. |
| 17 | Web production build | PASS. Next.js 15.5.29, exit 0. |
| 18 | Playwright | PASS. 16 passed. |
| 19 | No external sending | PASS. No new send route. Playwright covers capture and fixture paths. |
| 20 | No external calendar writes | PASS. Calendar e2e keeps bookings internal. |

## Commands and exit codes

| Command | Exit |
|---|---|
| `pnpm install --frozen-lockfile` | 0 |
| `pnpm db:setup` | 0 |
| `pnpm lint` | 0 |
| `pnpm typecheck` | 0 |
| `pnpm test` | 0 |
| `pnpm check:source` | 0 |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0 |
| `pnpm test:e2e` | 0 |
| `npm_config_registry=https://registry.npmjs.org node scripts/check-audit.mjs` | 0 |
| `npm_config_registry=https://registry.npmjs.org pnpm audit --json` | 0, metadata all zeros, 648 dependencies |

`pnpm test` counts: audit checker unit tests 8; shared 58; integrations 10; agent-core 6; database 42; API 38; worker 37; web secret scan PASS.

## Not run

Ollama at `127.0.0.1:11434` refused the connection. The 30 November acceptance is the last recorded model run. This acceptance does not treat that earlier run as a new execution.

## Remaining limitations

`prisma-client-js` is still the generator. Prisma 7.10.1 supports it. A later Prisma release may require the `prisma-client` generator and a custom output path. No statement timeout is set on the pool. `eslint@9.39.5` still prints a deprecation warning and is not an advisory. The public audit reported no remaining vulnerabilities.

External email, WhatsApp, and calendar writes remain unauthorized.
