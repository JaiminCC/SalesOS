# Backup and restore

Two local drills were recorded on 9 December 2026. They are different databases.

## Development database drill

`scripts/backup-drill.mjs` dumped the local development database from `infra-postgres-1`, restored it into `salesos-sprint14-restore`, checked tenant count and forced RLS on `subscriptions`, then deleted the container and the archive.

- status `RESTORED`
- duration 4542 ms
- archive size 14475819 bytes
- checksum `a54fde2f7d2e4cf2c5dc90f43fedcfa150df698b6bc13a69620e014862278657`
- destination `LOCAL_ISOLATED_CONTAINER`
- restored tenant count 3121
- `subscriptions` forced RLS true
- restore exit 0
- no published ports on the restore container

That archive is the development database. The 3,121 tenants are local development rows, not a customer-free fixture, and the API and worker were not booted against it. It was not reused for Sprint 14.1. The archive was not uploaded off the host. A `backup_runs` row was inserted on the source database. This does not prove an off-host backup.

## Sprint 14.1 fixture restore

`scripts/acceptance-stack.mjs` dumped only the isolated acceptance database. The tenant names were `Acceptance Tenant`, `Northstar Demo`, and `Sample Agency`. The ciphertext SHA-256 was `0fc15225acd61a7b2e0a1970bd31177c37e53809e2d0951bd147ee5995d3dfdc`, size 714818 bytes. `pg_restore` exited 0. The API and worker then ran against that restored database. Details and the application checks are in `docs/SPRINT_14_1_RESTORE_ACCEPTANCE.md`.

The encrypted fixture and both Compose projects were removed. Redis queue contents were not in either dump.
