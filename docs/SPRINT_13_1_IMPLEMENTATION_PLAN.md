# Sprint 13.1 implementation plan

Sprint 13.1 closes the gaps left after the local Sprint 13 foundation. It does not rebuild that foundation and it does not start Sprint 14.

## Gaps found

- `analytics_report_schedules` stored a cadence and a next time, and no worker generated a run.
- Saved reports could be created and exported. Clone, archive, version history, and server pagination were missing.
- The crash coverage stopped at one persist kill. The other kill points and a real BullMQ stall were not executed.
- Lead groups were source and grade only, even though accounts store industry, country, and size.
- Data quality stopped at unknown consent and unrated leads.
- Local model usage with `cost_minor = 0` could be read as a measured cost of zero.
- The full Playwright suite had not been rerun after the analytics caption fix.
- Six dependency exceptions still expire on 4 December 2026.

## Files

- Forward-only migration `20261130233000_analytics_schedules`. The applied `20261130220000_analytics` migration stays unchanged.
- `packages/database/src/analytics-schedule.ts` claims a due schedule, writes one run, and can store an export.
- `packages/database/src/analytics-dimensions.ts` reads stored account and lead fields.
- `packages/shared/src/analytics.ts` adds the next local schedule instant and the page-size allowlist.
- Report and schedule routes live on the existing analytics controller.
- `AnalyticsReports.jsx` lists, clones, archives, schedules, pauses, resumes, and exports.
- Worker recovery and BullMQ stall specs execute the kill points.
