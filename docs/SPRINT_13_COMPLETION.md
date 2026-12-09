# Sprint 13 completion

Sprint 13 is a working local analytics foundation with truthful gaps. It is not a claim that every requested chart exists.

Implemented and tested:

- Tenant-isolated analytics tables, forced RLS, and a forward-only migration.
- One shared metric catalog and server-side calculations.
- Provenance splits for mail, WhatsApp, simulations, drafts, and meetings.
- Replace-only daily snapshots and a SIGKILL during snapshot persist.
- Executive, funnel, campaign, communication, meeting, agent, usage, revenue, report, export, and data-quality screens backed by the API.
- User-entered opportunities, per-currency pipeline and forecast, and unavailable recognized revenue.
- Saved reports, permission checks on metric keys, and formula-safe CSV.
- Two-organization browser isolation and no database ids in the analytics URL.

Still narrower than the request:

- Data quality covers unknown consent and unrated leads. It does not score every listed quality rule.
- Lead groupings are source and grade. Industry, geography, and company size are not separate breakdowns.
- Report clone, archive, and a dedicated version page are not separate screens. Revisions can be stored by `reviseAnalyticsReport`.
- Scheduled report rows exist. No scheduler sends or displays a generated schedule. Nothing is emailed.
- The crash test covers persist kill, lease recovery, duplicate delivery, and tenant suspension. It does not run a separate kill for every requested case.
- Drilldowns open the existing lead, campaign, and agent screens. They do not open a filtered record id.
- Lists return at most 100 reports. They are not a full page-size control.

No email, WhatsApp, or calendar write was enabled. Sprint 14 was not started. Nothing was committed.
