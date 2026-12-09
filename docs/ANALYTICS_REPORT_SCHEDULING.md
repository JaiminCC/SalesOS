# Analytics report scheduling

Schedules live in `analytics_report_schedules`. PostgreSQL is the source of truth. A schedule stores the report, the pinned version number, `DAILY`, `WEEKLY`, or `MONTHLY`, the IANA time zone, the local hour, the weekday or month day, the next due time, the last due time, the last success time, the status, the failure count, and the last error.

The next due time is a real UTC instant computed from the local civil clock. A weekly schedule uses the requested weekday. A monthly schedule uses the requested day, or the last day of a shorter month. A local hour that does not exist on a daylight-saving transition is not stored. The following valid local hour is used.

The worker asks `list_due_analytics_schedules()` for due active rows. That function is owned by `salesos_directory` and executable only by `salesos_worker`. The worker writes one pending outbox event, `analytics.report.generate.v1`, and the existing publisher enqueues `analytics.report.generate`. A second scan does not insert another pending event for the same schedule.

Execution claims the row by moving `lease_version` and `lease_until`. The run is inserted with the due time. A second worker, or a repeated delivery of the same due time, finds that run and does not insert another. A pause, a disabled schedule, a suspended tenant, and a revoked membership stop the run and surface an error. They do not write a successful result. An archived report writes one failed run with `REPORT_ARCHIVED` and advances the next due time so the schedule does not spin.

A manual run uses its own idempotency key. It does not move the next due time. A resume after a missed window records `MISSED_WHILE_PAUSED` and sets the next future instant. Missed windows are not backfilled.

A requested export is stored as an analytics export artifact. Nothing is emailed and nothing is sent on WhatsApp. A generated run is stored inside SalesOS. It is not a delivery to a person.
