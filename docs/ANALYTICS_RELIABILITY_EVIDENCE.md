# Analytics reliability evidence

The crash child is `apps/worker/src/analytics-crash.ts`. It writes the pause token and then sleeps. The parent sends SIGKILL only after that token is on stdout. A run that exits before the token fails the test.

| Point | Pause token | What the test observed |
|---|---|---|
| A. Before claim | `before-claim` | No new snapshot from that child. |
| B. After claim | `after-claim` | The claim can be recovered after the lease is expired. |
| C. During calculation | `calculating` | A lead inserted while the child was paused is included by the replacement aggregate. |
| D. During the snapshot transaction | `persist` | The snapshot count stays zero until a later successful aggregate. |
| E. After commit, before acknowledgement | `after-commit` | The committed snapshot remains one. |
| F. During report generation | `report` | The killed child leaves zero runs. The following execution writes one, and a repeat returns that same run. |
| G. During CSV generation | `export` | The killed child leaves zero artifacts. The replay returns the same export job. |
| H. During freshness update | `freshness` | The kill is inside the snapshot transaction, so that attempt rolls back. The earlier committed snapshot remains. |
| I. Lease expiration | none | The test sets `lease_until` to the epoch and `recoverExpiredAnalytics` marks the run failed. |
| J. BullMQ stall | `calculating` | `analytics-stall.spec.ts` kills the worker that holds the lock. A second worker on the same queue redelivers the job. One snapshot remains. This is a stalled-job redelivery, not an in-process second call. |
| K. Duplicate aggregation | none | The same handler and the same BullMQ job id are both checked. One snapshot remains. |
| L. Suspended tenant | none | The next aggregate throws `TENANT_SUSPENDED`. |
| M. Permission revoked during export | none | Suspending the membership makes the export throw `PERMISSION_REVOKED`. |
| N. Source change during aggregation | `calculating` | The replacement snapshot count is the prior count plus the inserted lead. |

Calling the handler twice is labeled as handler repetition in the kill spec. The stall spec is the real queue redelivery.
