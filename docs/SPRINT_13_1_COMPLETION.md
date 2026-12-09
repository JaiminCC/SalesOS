# Sprint 13.1 completion

Recorded 30 November 2026. Sprint 13.1 adds schedule execution, report lifecycle, server pagination, stored-field breakdowns, data-quality counts, and the crash matrix on top of the Sprint 13 foundation. It does not start Sprint 14.

## What shipped

- Migration `20261130233000_analytics_schedules` adds schedule status, timezone, pinned version, lease, and run idempotency. `20261130220000_analytics` was not edited.
- The worker enqueues `analytics.report.generate` for due schedules and writes one run per due time. Pause, resume, disable, archive, and manual run are stored in PostgreSQL. Nothing is emailed or sent on WhatsApp.
- Clone creates a new report. Archive keeps runs. A later version does not rewrite a stored result. The list is paged at 10, 25, 50, or 100.
- Lead breakdowns use stored industry, country, company size, grade, product, ICP, and assigned versus unassigned. Counts under five are suppressed. Contact names are not grouped.
- Data-quality counts use stored blanks, stale research dates, empty citation lists, failed runs, and incomplete opportunities. Missing currency stays `UNAVAILABLE` because the column is required.
- Local model usage is `LOCAL_UNMETERED_COST`. A stored `cost_minor` of 0 is not an electricity or compute cost. Historical `llm_usage` rows are not rewritten.

## Validation

`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check:source`, the production web build, and `pnpm test:e2e` exited 0. Playwright passed 16 tests. The public-registry audit reported the same six exceptions. The local CodeArtifact registry cannot audit, and that failure is not treated as a clean result. The database migration probe applied the history on a clean database. Local Ollama `gemma4:e4b` accepted a narrative in 16998 ms without inventing revenue or sends.

## Verdict

Sprint 13 is PASS for the conditions in `docs/SPRINT_13_FINAL_ACCEPTANCE.md`. The dependency exceptions still expire on 4 December 2026 and were not extended.
