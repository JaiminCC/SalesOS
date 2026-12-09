# Sprint 14.1 restore acceptance

Recorded 9 December 2026 from the same `node scripts/acceptance-stack.mjs` run as the container acceptance. Exit 0. The restore project was `salesos-sprint141-restore`. It was deleted with its volume after the checks.

## Data source

The backup is a logical dump of the fresh acceptance database, taken after seed and one registered fixture user. The tenant names in both the source and the restored database were exactly:

- `Acceptance Tenant`
- `Northstar Demo`
- `Sample Agency`

`Northstar Demo` and `Sample Agency` come from `packages/database/src/seed.ts`. `Acceptance Tenant` is the organization registered by the acceptance script. The script then sets that fixture user to `ACTIVE` inside the isolated database because the production image refuses captured mail. No other tenant name was present.

This is not the 9 December development-database drill. That earlier archive contained 3,121 tenants from `infra-postgres-1`, checksum `a54fde2f7d2e4cf2c5dc90f43fedcfa150df698b6bc13a69620e014862278657`, and was not reused. The 14.1 artifact contains no customer extract.

The dump was encrypted with AES-256-GCM before it was written. The key stayed in the script process. The encrypted file and the env file were removed in `finally`. The checksum below is of the ciphertext.

| Field | Value |
| --- | --- |
| Ciphertext SHA-256 | `0fc15225acd61a7b2e0a1970bd31177c37e53809e2d0951bd147ee5995d3dfdc` |
| Ciphertext size | 714818 bytes |
| `pg_restore` exit | 0 |
| Migration rows | 33 |
| `subscriptions` forced RLS | true |

Before restore, the empty database received `salesos_app`, `salesos_worker`, `salesos_identity`, `salesos_directory`, `salesos_definer`, and `salesos_outbox`. The login roles are `NOSUPERUSER` and `NOBYPASSRLS`. `salesos_directory` and `salesos_outbox` are `NOLOGIN` and `BYPASSRLS`. `salesos_definer` is `NOLOGIN` and `NOBYPASSRLS`. Application containers were not given the database superuser.

## Application use of the restored database

| Check | Result |
| --- | --- |
| API ready | 200 |
| Login and `/auth/me` | 200, 200 |
| Preference write | 200 |
| Billing read | 200 |
| Invoice status | `PAYMENT_PENDING` |
| Payment status | `SANDBOX_RECORDED` |
| `PAID_VERIFIED` present | no |
| Subscription for Acceptance Tenant | `TRIALING` |
| Saved report named `Acceptance report` | 1 |
| Analytics overview | 200 |
| `salesos_app` subscriptions with no tenant setting | 0 |
| `salesos_app` subscriptions with the acceptance tenant set | 1 |
| Worker log | `worker started`, Postgres `up`, Redis `up` |
| New outbox ping on the restored database | `SUCCEEDED` |

`pg_restore` exit 0 is not the pass condition. The pass condition is the API login, the tenant-scoped preference write, the preserved invoice and report, the hidden cross-tenant count, and the worker job.

Redis queue contents were not in the dump and were not restored. The worker job was created in PostgreSQL after the restore and then claimed by the new worker.
