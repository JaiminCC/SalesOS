# Deployment rollback

Migrations `20261209150000_enterprise_readiness` and `20261209153000_enterprise_identity_grants` are forward-only. Their files were not edited after they were applied. SHA-256 of `migration.sql` is `48da64ebf387d98f294c5a2ebae22a8b266ee1d2372781c99de3a7251c2a89ad` for the readiness migration and `e206330de24a87541a036de1c7ef04f0647e6e0be6055ab7765fb83775801bd0` for the identity grants. Prisma migrate deploy on the isolated database recorded 33 migrations. The development database reported 33 migrations and none pending.

Rolling the application image back without reversing those migrations is compatible because the new tables are unused by older code. Reversing the schema is a maintenance window: drop the new tables and functions only after the new application is stopped. This sprint did not rehearse that rollback on a production host.

A failed migration stops the deploy. A disposable PostgreSQL 16 container without pgvector rejected the migration and exited 1. Do not continue with a partially applied migration.
