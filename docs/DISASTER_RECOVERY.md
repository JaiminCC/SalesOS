# Disaster recovery

Proposed objectives, not measured production guarantees: recover the database to the last successful logical backup, and restore application service after the database and Redis are healthy.

The development-database drill restored SQL state in about 4.5 seconds and did not boot the API or worker. Sprint 14.1 then restored a separate fixture database and booted both. The API logged in and wrote a preference. The worker completed a new outbox ping. That fixture is the acceptance seed plus one registered user, not the 3,121-tenant development dump.

Redis and BullMQ contents were not restored in either drill. Committed work that was written to the PostgreSQL outbox can be claimed again by the worker. The isolated `SIGKILL` test showed that: the replacement worker marked a newly inserted pending outbox row `SUCCEEDED`. Jobs that existed only in Redis are not reconstructed. Do not describe the queue as fully recovered.

Stopping Redis or PostgreSQL made `/health/ready` return 503. Readiness returned 200 after the dependency came back. This was not a Contabo host failure, and it was not an off-host restore.
