# Sprint 14.1 completion

**Local Sprint 14: PASS. Production launch: NOT READY.**

Completed 9 December 2026. Nothing was committed, pushed, or started on Contabo. Live payments and live providers stayed off.

## What closed

Production images built and the isolated Compose project booted. API live and ready returned 200, the web root returned 200, and the worker processed an outbox ping. A second project restored an encrypted dump of that fixture database. The API logged in, wrote a preference, and read the preserved invoice. The worker processed a new outbox ping against the restored database. Forced row-level security hid subscriptions until the tenant setting was present.

Playwright passed 19 tests, including MFA enrollment and local OIDC. `pnpm test` passed. The public audit reported 0 uncovered advisories. `node scripts/validate-deployment.mjs` passed.

## Commands that exited 0

- `pnpm install --frozen-lockfile` exited 0. The lockfile was already up to date.
- `pnpm db:setup` exited 0. The development database at `127.0.0.1:55433` has 33 migrations and none pending.
- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm check:source`
- `NODE_ENV=production pnpm --filter @salesos/web build` (Next.js 15.5.29)
- `pnpm test:e2e` (19 passed)
- `npm_config_registry=https://registry.npmjs.org node scripts/check-audit.mjs`
- `node scripts/validate-deployment.mjs`
- `node scripts/acceptance-stack.mjs`

`pnpm test` counts were unchanged: check-audit 8, shared 58, integrations 10, agent-core 6, database 44, api 40, worker 37, and the web secret scan passed.

## Not executed, and not counted as passed

- Worker restart during report generation. The report save is an API call.
- Expired session after an API restart.
- Public TLS. Local internal HTTPS failed, and the probe used HTTP on loopback.
- Ollama. No new model run was attempted.
- Off-host backup, Contabo, DNS, production secrets, and provider activation.

Evidence is in `docs/SPRINT_14_1_CONTAINER_ACCEPTANCE.md`, `docs/SPRINT_14_1_RESTORE_ACCEPTANCE.md`, and `docs/SPRINT_14_1_SECURITY_REVIEW.md`.
