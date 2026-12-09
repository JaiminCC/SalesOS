# Analytics report builder

`validateReportDefinition` accepts one to twelve catalog keys, a grain, an optional group, a timezone, and a half-open range of at most 366 days. Unknown keys, duplicates, and inverted ranges fail. The payload is JSON. It is not SQL and it is not evaluated as JavaScript.

Saving checks that the caller holds each metric's permission. Versions append to `analytics_report_versions`. A run reads the pinned version and stores that result. A later edit does not rewrite a stored run. Clone creates a new report. Archive keeps the runs. The list is paged on the server. The lifecycle is described in `docs/ANALYTICS_REPORT_LIFECYCLE.md`.
