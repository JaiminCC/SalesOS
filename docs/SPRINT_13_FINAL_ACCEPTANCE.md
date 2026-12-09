# Sprint 13 final acceptance

**Functional verdict: PASS. Security release: PASS on 9 December 2026.**

The analytics behavior below passed on 30 November 2026. The same day the dependency checker rejected the expired deepmerge-ts exception. Later on 9 December 2026 Prisma 7.10.1 replaced Prisma 6.19.3, `deepmerge-ts` resolved to 8.0.2, the exception was removed, and `node scripts/check-audit.mjs` against the public npm registry exited 0. The validation record is `docs/security/PRISMA_7_RELEASE_ACCEPTANCE.md`. This tree was not committed by that run.

The signed-in dashboard reads stored tenant rows. Missing provider evidence and recognized revenue stay unavailable. Simulations are not labeled as sends. Scheduled reports are generated inside SalesOS and are not described as delivered. Clone, archive, version history, and server pagination keep historical runs intact.

`pnpm test:e2e` passed 16 tests on 30 November 2026, including the analytics flow for overview, funnel, campaigns, email, WhatsApp, meetings, agents, model cost, revenue, opportunity pipeline, clone, schedule, pause, resume, archive, export, data quality, a second tab, and a second organization.

External email, WhatsApp, and calendar writes remain not authorized. The earlier exception register is closed: no advisory remains, and no `reviewBy` date was extended. Ollama was not rerun on 9 December 2026 because `127.0.0.1:11434` refused the connection. The 30 November Ollama acceptance remains the last recorded model run.

Known limits: a monthly schedule does not backfill windows missed while paused; lead breakdowns read at most 5000 rows; owner is assigned or unassigned; missing currency cannot be counted because the column is required; a viewer-role browser denial was not added as its own Playwright case. Revenue routes still require `analytics.revenue.read` and `analytics.revenue.manage`.
