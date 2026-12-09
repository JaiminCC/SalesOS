# Prisma 7 row-level security validation

**Date:** 9 December 2026  
**Client:** Prisma 7.10.1 with `@prisma/adapter-pg` 7.10.1  
**Suite:** `packages/database/src/isolation.spec.ts` and `packages/database/src/definer.spec.ts`, executed by `pnpm test` against the local PostgreSQL database

`withTenant` still opens `prisma.$transaction` and runs `SELECT set_config('app.tenant_id', tenantId, true)`. The third argument keeps the setting local to that transaction. The adapter does not get a session-level `SET`.

## Results

`pnpm --filter @salesos/database test` reported 21 files and 42 tests passed. That count includes the isolation, security-definer, and clean-database migration probe tests. Vitest did not report any skipped tests. Exit code 0.

The isolation file asserts all of the following on the real adapter, not a mock:

- Every table in `TENANT_TABLES` has `relrowsecurity` and `relforcerowsecurity`. Every `tenant_id` column is in that list.
- `membership.findMany()` with no tenant context returns `[]`.
- Inside a tenant A transaction, `current_setting('app.tenant_id', true)` is tenant A and every returned membership belongs to tenant A.
- The next query on the same client sees an empty `app.tenant_id` and zero memberships.
- A tenant A transaction that asks for tenant B memberships returns `[]`.
- Two concurrent `withTenant` calls, one for tenant A and one for tenant B, each read only their own `current_setting` and their own memberships. After both commit, the pooled connection has an empty tenant setting and `membership.findMany()` is empty.
- The application adapter's `current_user` is `salesos_app` and `rolbypassrls` is false.
- The worker adapter's `current_user` is `salesos_worker`, `rolbypassrls` is false, and a context-free membership read returns `[]`.
- The identity adapter's `current_user` is `salesos_identity` and `rolbypassrls` is false.
- A raw `salesos_app` connection is denied `SELECT id FROM users`.
- `tenant_is_active` returns true for the seeded tenant and false for an unknown tenant id.

The security-definer file still checks that the application and worker roles cannot bypass row security, that outbox listing stays on the worker role, and that suspended tenants and another tenant's jobs are not revealed through the application role.

## Checksums

All 31 `migration.sql` files were hashed and compared with `_prisma_migrations.checksum`. Applied rows: 31. Files: 31. Mismatches: none. Unfinished migrations: none. `git diff` shows no edits to tracked migration SQL. The two analytics migration directories were already untracked Sprint 13 files; their checksums match the applied rows. `pnpm db:migrate` reported `No pending migrations to apply` on the existing `salesos` database.

The migration probe creates `salesos_migration_probe`, grants connect to `salesos_app` and `salesos_worker`, runs `prisma migrate deploy` twice, and checks `tenant_is_active`, `list_pending_outbox`, and the `vector` extension. It passed inside the database suite.
