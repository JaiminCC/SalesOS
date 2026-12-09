# Prisma 7 compatibility

**Date:** 9 December 2026  
**Versions:** `prisma@7.10.1`, `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `pg` already at `^8.16.3` (lockfile `8.23.1`)

## CLI

`pnpm db:setup` completed in this order: generate, build `@salesos/shared` and `@salesos/integrations`, `db:role`, `migrate deploy`, seed. Generate loaded `prisma.config.ts` and wrote the client into `@prisma/client`. Migrate reported 31 migrations and no pending work. Seed printed `seed complete`.

`prisma migrate deploy` from the migration probe and from Playwright global setup still receives `DATABASE_URL` in the process environment. The config loads dotenv with `override: false`, so that explicit URL wins over the repository `.env`. Playwright continues to migrate `salesos_e2e` rather than the development database.

No script uses `prisma db execute --schema` or `--url`. Those flags were not required. `prisma db push` is not a setup step.

## Runtime

Typecheck passed after generation. The interactive `$transaction` callback, `$queryRaw`, `$executeRaw`, and `$disconnect` still behave as the existing call sites expect. Tenant context is set inside the transaction. Commit and rollback are covered by the existing database, API, and worker suites, which all passed on this client.

Worker concurrency stays 4. The adapter pool maximum is 10 per process. Idle connections close after 30 seconds, and `allowExitOnIdle` lets a finished test process exit. A failed adapter connection is a thrown query error. The worker recovery tests still fail a job closed rather than marking it complete: the worker suite, including the SIGKILL and BullMQ stall files, passed 37 tests.

API boot: `tsx src/main.ts` logged `api listening` on `127.0.0.1:3001`. `GET /health/live` and `GET /health/ready` returned 200. Worker boot logged `worker started` and, after `SIGTERM`, `worker stopped`, which is written only after `prisma.$disconnect()`.

## Transactions that stayed on the existing paths

The passing API, worker, and Playwright suites cover CRM lead creation and qualification, campaign preparation, mailbox capture, WhatsApp fixture ingress, calendar bookings and approval, agent workflow runs, analytics aggregation and reports, and CSV export metadata. No new send route was added. Playwright's 16 tests include the assertions that campaigns do not send, the inbox does not claim a live send, WhatsApp does not send, and calendar bookings stay internal.

## Left as it is

The generator is still `prisma-client-js`. Prisma 7.10.1 accepts it and emits the client at the `@prisma/client` import path. The newer `prisma-client` generator, which requires a custom output directory, was not adopted. No query statement timeout was configured. Prisma 8 was not installed.
