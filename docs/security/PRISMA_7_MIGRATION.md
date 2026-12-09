# Prisma 7 migration

**Date:** 9 December 2026  
**Selected release:** Prisma 7.10.1  
**Rejected candidates:** `@prisma/config@7.10.0` (depends on `deepmerge-ts@7.1.5`) and Prisma `8.0.0-rc.42` (release candidate)

## Why this version

GHSA-ggr8-5vv4-36mx is fixed only in `deepmerge-ts >=8.0.0`. Prisma 6.19.3 pulls `deepmerge-ts@7.1.5` through `@prisma/config@6.19.3`. `deepmerge-ts@7.1.6` does not fix the advisory. An override to 8.x would replace the version Prisma 6 declares, so it was not used.

The npm registry metadata on 9 December 2026:

| Package | Version | `deepmerge-ts` |
|---|---|---|
| `@prisma/config` | 7.10.0 | 7.1.5, rejected |
| `@prisma/config` | 7.10.1 | 8.0.2, installed |
| `prisma` | 7.10.1 | matching CLI |
| `@prisma/client` | 7.10.1 | matching client |
| `@prisma/adapter-pg` | 7.10.1 | PostgreSQL driver adapter |

There is no Prisma 7.11 or 7.12. After `pnpm install`, `pnpm-lock.yaml` contains one `deepmerge-ts` entry, `8.0.2`, required by `@prisma/config@7.10.1`. No `deepmerge-ts@7` remains.

## Configuration

`packages/database/prisma.config.ts` is the Prisma 7 config. It loads `.env` from the database package directory and from the repository root with `override: false` and `quiet: true`, then sets:

- `schema`: `prisma/schema.prisma`
- `migrations.path`: `prisma/migrations`
- `migrations.seed`: `tsx src/seed.ts`
- `datasource.url`: `env('DATABASE_URL')`

The schema datasource no longer contains `url = env("DATABASE_URL")`. Models and migration SQL were not edited for this upgrade. The `package.json#prisma` block was removed because the config file now owns the schema path and the seed command. `db:seed` is still `tsx src/seed.ts`. `db:setup` is still generate, build shared packages, create roles, `migrate deploy`, then seed.

`packages/database/src/run-prisma.ts` still spawns the Prisma CLI from the database package, which is where `prisma.config.ts` is discovered. `prisma db push` is not used.

## Client

The generator stays `prisma-client-js`. Prisma 7.10.1 generated the client into `@prisma/client`. Imports of `Prisma` and `PrismaClient` from `@salesos/database` did not change.

`createPrismaClient(databaseUrl)` is the only constructor. It creates a `pg.Pool` for that URL and passes it to `new PrismaPg(pool, { disposeExternalPool: true })`, then `new PrismaClient({ adapter })`. The constructor no longer accepts `datasources.db.url`.

Callers and the URL each one passes:

| Caller | URL | Role |
|---|---|---|
| API `DatabaseService` | `DATABASE_URL_APP` | `salesos_app` |
| Worker `main` | `DATABASE_URL_WORKER` | `salesos_worker` |
| API `IdentityDatabase` | `DATABASE_URL_IDENTITY` | `salesos_identity` |
| Migrations, role setup, seed, admin tests | `DATABASE_URL` | database owner |

`salesos_directory` is still the security-definer function owner. It is not a Prisma pool. `ensure-app-role.ts` still uses a raw `pg` client and still creates the three login roles as `NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`.

## Pool

Each client has its own pool: maximum 10 connections, idle timeout 30 seconds, connection timeout 10 seconds, and `allowExitOnIdle: true`. Worker concurrency remains 4, so one worker process stays inside that maximum. No statement timeout was added. `$disconnect` disposes the pool because `disposeExternalPool` is true. The worker `SIGTERM` handler still calls `prisma.$disconnect()` before it logs `worker stopped`. The API and identity services still disconnect from `onModuleDestroy`.

## What did not change

Applied migration SQL, migration checksums, database names, tenant RLS policies, directory and identity privilege boundaries, and the external-delivery gates. Live email, live WhatsApp, and live calendar writes stay unauthorized.
