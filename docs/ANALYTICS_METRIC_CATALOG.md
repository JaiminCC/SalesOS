# Analytics metric catalog

Definition version is `1`. The catalog is `METRIC_CATALOG` in `packages/shared/src/analytics.ts`. Screens do not calculate their own KPIs.

Counts use the stored row. Status metrics leave `value` null. The status is one of `ACTUAL`, `INTERNAL_ONLY`, `SIMULATED`, `STUB_TEST`, `LOCAL_CAPTURE`, `MODEL_GENERATED`, `DETERMINISTIC_FALLBACK`, `PROVIDER_VERIFIED`, `UNAVAILABLE`, `INSUFFICIENT_DATA`, `HISTORY_INCOMPLETE`, `UNKNOWN`, `FORECAST_ESTIMATE`, or `SMALL_COHORT`.

Executive keys, all requiring `analytics.overview.read`, are `crm.active_leads`, `crm.qualified_leads`, `crm.review_required`, `crm.new_leads`, `campaign.total`, `agents.completed`, and `agents.failed`.

Other families use their own permissions: campaigns, communications, meetings, agents, usage, revenue, leads, and data quality. A saved report is rejected when the caller lacks the metric permission.

`email.sent`, `meetings.external`, `campaign.delivery`, and `revenue.recognized` are status metrics. They become counts only when the supporting evidence row exists. Recognized revenue has no source, so it stays `UNAVAILABLE`.
