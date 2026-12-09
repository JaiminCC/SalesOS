# Sprint 13 implementation plan

Sprint 13 reports authorized SalesOS rows. It does not invent engagement, delivery, or revenue.

## Source rule

Every displayed number comes from a tenant-scoped query in `packages/database/src/analytics-read.ts`. The metric text comes from `packages/shared/src/analytics.ts`. A missing supporting event is `UNAVAILABLE`, `INSUFFICIENT_DATA`, `UNKNOWN`, or `HISTORY_INCOMPLETE`. It is not stored as zero.

## Built

- Forward-only migration `20261130220000_analytics`.
- Versioned catalog, report DSL, timezone buckets, integer forecast, and formula-safe CSV.
- Live tenant reads, replace-only daily snapshots, leased aggregation, and expired-lease recovery.
- Saved reports, report versions, idempotent CSV exports, and user-entered opportunities.
- Signed-in analytics screens and NestJS routes with the existing session and permission guards.
- Reconciliation, SIGKILL-during-persist, duplicate-job, and second-organization checks.

## Explicitly not built

- Email, WhatsApp, or calendar delivery.
- Invoices, payments, or recognized revenue.
- Exchange rates.
- A model narrative that changes a KPI. If Ollama is down, the acceptance record says it was not tested.
- Sprint 14.
