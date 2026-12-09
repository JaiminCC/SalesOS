# Analytics operations

`POST /api/v1/management/analytics/operations` requires `analytics.operations.read`. It refreshes the snapshot and then returns the operations view. That view does not include revenue, funnel, or message metrics.

Freshness is the `analytics_source_freshness` row named `analytics`, updated when a snapshot commits. Aggregation runs keep `PENDING`, `RUNNING`, `SUCCEEDED`, `FAILED`, and `CANCELLED` as the status check allows. A suspended tenant or a membership that is not `ACTIVE` stops the write with `TENANT_SUSPENDED` or `PERMISSION_REVOKED`.
