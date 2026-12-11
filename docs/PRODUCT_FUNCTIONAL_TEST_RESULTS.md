# Product functional test results

Recorded on 9 December 2026 against the uncommitted functional-audit tree on `135c7c87713e9f3c4b19a02c42a034fb78888243`. Exit codes are from the commands in this phase. A sandbox failure of `pnpm typecheck` (`listen EPERM` on the tsx IPC pipe) was discarded and the command was re-run outside the sandbox.

| Command | Exit |
| --- | --- |
| `pnpm install --frozen-lockfile` | 0. Lockfile already up to date. pnpm 9.15.9. |
| `pnpm db:setup` | 0. Prisma client 7.10.1 generated. 33 migrations found. None pending on `salesos` at `127.0.0.1:55433`. Seed complete. |
| `pnpm lint` | 0 |
| `pnpm typecheck` | 0 |
| `pnpm check:source` | 0. `PASS source syntax and feature presence checks`. |
| `pnpm test` | 0 |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0. Next.js 15.5.29. Routes `/`, `/_not-found`, `/workspace/[[...slug]]`. |
| `pnpm test:e2e` | 0. 19 passed, 2.8m, after the human-override control was added. |
| `npm_config_registry=https://registry.npmjs.org node scripts/check-audit.mjs` | 0. `Audit advisories are covered by the exception list (0).` |
| `node scripts/validate-deployment.mjs` | 0. Database and Redis stay unpublished, images are pinned, containers run as node. |

`pnpm test` package results:

| Package | Files | Tests |
| --- | --- | --- |
| `scripts/check-audit.test.mjs` | 1 | 8 |
| `@salesos/shared` | 13 | 58 |
| `@salesos/integrations` | 7 | 10 |
| `@salesos/agent-core` | 4 | 6 |
| `@salesos/database` | 22 | 44 |
| `@salesos/api` | 15 | 40 |
| `@salesos/worker` | 17 | 37 |
| `@salesos/web` secret scan | — | PASS web source does not reference server secrets |

Playwright, one worker, Chromium, final tree:

| Spec | Result |
| --- | --- |
| `agents.spec.ts` | 1 passed, 10.7s |
| `analytics.spec.ts` | 1 passed, 8.1s |
| `auth-flow.spec.ts` | 1 passed, 12.8s |
| `calendar.spec.ts` | 2 passed, 4.8s and 9.2s |
| `campaign.spec.ts` | 1 passed, 7.1s |
| `crm.spec.ts` | 1 passed, 8.8s |
| `enterprise-auth.spec.ts` | 2 passed, 4.8s and 7.7s |
| `enterprise.spec.ts` | 1 passed, 7.1s |
| `mailbox.spec.ts` | 2 passed, 2.6s and 13.7s |
| `management.spec.ts` | 2 passed, 8.7s and 12.2s |
| `products.spec.ts` | 1 passed, 4.7s |
| `whatsapp.spec.ts` | 1 passed, 4.8s |
| `workflows.spec.ts` | 3 passed, 8.2s, 10.8s, and 15.3s |

`curl` to `http://127.0.0.1:11434/api/tags` returned connection refused (curl exit 7). Real-model acceptance is `REAL_MODEL_NOT_EXECUTED`.

## Phase 2.1 re-run

Same commands after the CRM, campaign, agent, and layout changes. Unit counts matched the table above. `curl` to Ollama again exited 7.

| Command | Exit |
| --- | --- |
| `pnpm install --frozen-lockfile` | 0 |
| `pnpm db:setup` | 0 |
| `pnpm lint` | 0 |
| `pnpm typecheck` | 0 |
| `pnpm test` | 0 |
| `pnpm check:source` | 0 |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0 |
| `npm_config_registry=https://registry.npmjs.org node scripts/check-audit.mjs` | 0. Exception list still empty. |
| `node scripts/validate-deployment.mjs` | 0 |
| `pnpm test:e2e` | 1. 22 passed, 2 failed, 4.7m. |

The two failures were `mailbox.spec.ts` (the submit toast was not visible within 15 seconds; the draft was still `DRAFT`) and `responsive.spec.ts` (analytics at 390×844 overflowed the document by 124 pixels). The metric table now scrolls inside the page. The immediate re-run of `e2e/mailbox.spec.ts` and `e2e/responsive.spec.ts` exited 0: 3 passed.

A second full `pnpm test:e2e` then exited 1: 23 passed, 1 failed. `management.spec.ts` reloaded the Atlas Kit editor and the name field still showed Beacon Kit. The same spec re-run alone exited 0 (2 passed, 33.6s). That miss was not reproduced. It is recorded here and is not marked as a fixed defect.

Phase 2.1 specs in that suite: `agent-fixtures.spec.ts`, `campaign-surfaces.spec.ts`, `connected-journey.spec.ts`, `crm-surfaces.spec.ts`, and `responsive.spec.ts`.

Not re-executed in this phase: isolated production-image boot, fixture restore, a clean empty-database migration probe, six viewport measurements, and a new screenshot set. Sprint 14.1 already recorded the image and restore evidence on this commit. Those Dockerfiles were not changed here.

## Phase 2.2

Recorded on 11 December 2026. The Atlas/Beacon miss and the mailbox toast miss from the Phase 2.1 full runs are `IDENT-001` and `MAIL-001`. Both are fixed. `CAL-001` was found when a full run on Friday requested Saturday slots.

| Command | Exit |
| --- | --- |
| `pnpm install --frozen-lockfile` | 0 |
| `pnpm db:setup` | 0 |
| `pnpm lint` | 0 |
| `pnpm typecheck` | 0 |
| `pnpm test` | 0 |
| `pnpm check:source` | 0 |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0 |
| `npm_config_registry=https://registry.npmjs.org node scripts/check-audit.mjs` | 0. `Audit advisories are covered by the exception list (0).` |
| `node scripts/validate-deployment.mjs` | 0 |
| `pnpm test:e2e` run 1 | 0. 26 passed, 0 failed, 0 skipped, 252s |
| `pnpm test:e2e` run 2 | 0. 26 passed, 0 failed, 0 skipped, 251s |
| `pnpm test:e2e` run 3 | 0. 26 passed, 0 failed, 0 skipped, 250s |

No retries are configured. Dockerfiles were not changed, so the Sprint 14.1 container boot was not repeated. Ollama at `127.0.0.1:11434` did not accept a connection.

## Phase 2.3

Recorded on 11 December 2026. The connected journey on one organization was extended, and lead creation was wired to the `crm.leads` meter (`METER-001`). Unit counts matched the table above.

| Command | Exit |
| --- | --- |
| `pnpm install --frozen-lockfile` | 0. Lockfile already up to date. pnpm 9.15.9. |
| `pnpm db:setup` | 0. Prisma client 7.10.1. 33 migrations found. None pending on `salesos` at `127.0.0.1:55433`. Seed complete. |
| `pnpm lint` | 0. Repeated after the final simulation-step assertion: 0. |
| `pnpm typecheck` | 0. Repeated after that assertion: 0. |
| `pnpm test` | 0. check-audit 8, shared 58, integrations 10, agent-core 6, database 44, api 40, worker 37, web secret scan PASS. |
| `pnpm check:source` | 0. `PASS source syntax and feature presence checks`. |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0. Next.js compiled successfully. |
| `npm_config_registry=https://registry.npmjs.org node scripts/check-audit.mjs` | 0. `Audit advisories are covered by the exception list (0).` |
| `node scripts/validate-deployment.mjs` | 0. `PASS deployment configuration`. |
| `pnpm test:e2e` run 1 | 0. 26 passed, 0 failed, 0 skipped, 0 retries, 4.3m |
| `pnpm test:e2e` run 2 | 0. 26 passed, 0 failed, 0 skipped, 0 retries, 4.3m |
| `pnpm test:e2e` run 3 | 0. 26 passed, 0 failed, 0 skipped, 0 retries, 4.2m |

`curl` to `http://127.0.0.1:11434/api/tags` returned connection refused (curl exit 7). Real-model acceptance is `REAL_MODEL_NOT_EXECUTED`. The three Playwright runs used the same code tree. Auth-flow screenshots rewritten during those runs were restored afterward.

## Release closeout

Recorded on 11 December 2026 after lead usage was moved into the lead transaction. `packages/database` is 23 files and 53 tests, including the 9 tests in `lead-meter.spec.ts`. The other package counts match the table above.

| Command | Exit |
| --- | --- |
| `pnpm install --frozen-lockfile` | 0 |
| `pnpm db:setup` | 0. 33 migrations, none pending. |
| `pnpm lint` | 0 |
| `pnpm typecheck` | 0 |
| `pnpm test` | 0 |
| `pnpm check:source` | 0 |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0 |
| `npm_config_registry=https://registry.npmjs.org node scripts/check-audit.mjs` | 0. `Audit advisories are covered by the exception list (0).` |
| `node scripts/validate-deployment.mjs` | 0 |
| `pnpm test:e2e` run 1 | 0. 26 passed, 0 failed, 0 skipped, 0 retries, 4.4m |
| `pnpm test:e2e` run 2 | 0. 26 passed, 0 failed, 0 skipped, 0 retries, 4.4m |
| `pnpm test:e2e` run 3 | 0. 26 passed, 0 failed, 0 skipped, 0 retries, 4.2m |

The connected journey ran inside each full suite. Auth-flow screenshots rewritten by those runs were restored. No migration was added.
