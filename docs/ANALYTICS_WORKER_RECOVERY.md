# Analytics worker recovery

The crash test spawns `analytics-crash.ts` with `SALESOS_ANALYTICS_PAUSE=persist` and sends SIGKILL after the process writes `persisting`. The snapshot count stays zero. The test then expires the lease and `recoverExpiredAnalytics` marks the run `FAILED`. A later aggregate writes one snapshot.

The same job payload is processed twice and the snapshot count stays one. A BullMQ queue receives the same job id twice. The snapshot count stays one. A suspended tenant makes the next aggregate throw `TENANT_SUSPENDED`.

Sprint 13.1 executes the rest of the matrix. The letter-by-letter result is in `docs/ANALYTICS_RELIABILITY_EVIDENCE.md`. Handler repetition and the same-job-id add remain in the kill spec. The stalled-job redelivery is the separate stall spec.
