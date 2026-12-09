# Analytics historical snapshots

`analytics_daily_snapshots.payload` stores the same bundle the live query returns. The bucket start is the inclusive range start in the selected time zone. Event instants stay UTC. Display boundaries use `zonedMidnight`.

The range is half-open: the `to` date is excluded. The maximum span is 366 days. Buckets support hour, day, week, month, quarter, and year. Tests cover Asia/Kolkata, America/New_York, Europe/London, the March 2024 New York DST date, and the 2024-02-29 quarter start.

A snapshot and a later live query can differ after a source row changes. The next aggregate replaces the snapshot. The reconciliation test creates one lead, aggregates, adds another lead, aggregates again, and expects one snapshot whose active-lead value is 2.
