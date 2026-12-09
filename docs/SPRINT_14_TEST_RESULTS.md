# Sprint 14 test results

Recorded 9 December 2026 after the trial-subscription advisory lock. Each command below exited 0.

| Command | Result |
| --- | --- |
| `pnpm lint` | exit 0 |
| `pnpm typecheck` | exit 0 |
| `pnpm check:source` | exit 0 |
| `pnpm test` | exit 0 |
| `npm_config_registry=https://registry.npmjs.org node scripts/check-audit.mjs` | exit 0, `Audit advisories are covered by the exception list (0).` |
| `node scripts/validate-deployment.mjs` | exit 0 |
| `NODE_ENV=production pnpm --filter @salesos/web build` | exit 0, Next.js 15.5.29 |
| `pnpm test:e2e` | exit 0, 17 passed before the browser identity tests; exit 0, 19 passed after Sprint 14.1 |

`pnpm test` counts:

| Package | Files | Tests |
| --- | --- | --- |
| `scripts/check-audit.test.mjs` | 1 | 8 |
| `@salesos/shared` | 13 | 58 |
| `@salesos/integrations` | 7 | 10 |
| `@salesos/agent-core` | 4 | 6 |
| `@salesos/database` | 22 | 44 |
| `@salesos/api` | 15 | 40 |
| `@salesos/worker` | 17 | 37 |
| `@salesos/web` secret scan | — | pass |

The database suite includes the enterprise trial, quota, sandbox-payment, TOTP replay, and OIDC signature tests. The API suite includes MFA enrollment and challenge reuse, recovery-code reuse, forged and replayed sandbox payments, refusal of `PAID_VERIFIED`, cross-tenant invoice absence, local OIDC rejection and explicit linking, and session revocation. The worker suite includes the existing SIGKILL and BullMQ redelivery tests. Those worker tests were not rewritten for Sprint 14 billing.

`pnpm test:e2e` was run again after the Sprint 14.1 browser tests and exited 0 with 19 passed. The two new tests enroll MFA and complete a loopback OIDC login. The earlier 17-test run is the Sprint 14 product pass before those browser steps existed. The enterprise test still covers the signed-in Security Center, a draft invoice with no collected payment, preference reload, the SAML-not-implemented notice, an unverified integration, operations, platform-access denial, an internal incident, a second tenant with no foreign draft invoice, `/health/live`, and the absence of a UUID in the address bar.

The earlier full-suite failure on the Security Center overview was an internal server error while two requests opened the same trial. `openOrCreateTrial` now takes a transaction advisory lock before the read and insert. The 17-test run above is after that change and after rebuilding `@salesos/database`.

`curl` to `http://127.0.0.1:11434/api/tags` failed with connection refused. Ollama acceptance was not run. The last recorded model acceptance remains 30 November 2026.

Sprint 14.1 then built the three production images and started the isolated project. `node scripts/acceptance-stack.mjs` exited 0. The image IDs, health responses, and failure cases are in `docs/SPRINT_14_1_CONTAINER_ACCEPTANCE.md`. The fixture restore is in `docs/SPRINT_14_1_RESTORE_ACCEPTANCE.md`. The earlier development-database drill was not used for that restore.

`pnpm db:setup` on the development database reported 33 migrations and none pending.

Verification PNGs under `docs/verification` that Playwright rewrote were restored with `git checkout` and are not part of the Sprint 14 diff. Playwright output under `apps/docs/` is gitignored.
