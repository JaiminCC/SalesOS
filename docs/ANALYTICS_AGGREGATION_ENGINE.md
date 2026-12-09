# Analytics aggregation engine

`aggregateAnalytics` claims a `RUNNING` row in one transaction, then calculates and writes the snapshot in a second transaction. The snapshot upsert key is tenant, bucket start, and definition version. A second run replaces the payload. It does not add to it.

The second transaction commits only while the lease is still valid. `recoverExpiredAnalytics` marks an expired `RUNNING` row `FAILED` inside the tenant context. `SALESOS_ANALYTICS_PAUSE=persist` waits after the lease check and before the write so a SIGKILL test can prove the snapshot was not committed.

The worker handles `analytics.aggregate.incremental` and the other names in `ANALYTICS_JOB_NAMES`. A duplicate delivery of a succeeded run is acknowledged without another snapshot. The aggregate function does not insert a new outbox row, so a worker call cannot enqueue itself.

Daily, report, export, quality, freshness, and retention job names are registered. The incremental path is the one covered by the crash test. The schedule table exists. Sprint 13 does not send a scheduled report.
