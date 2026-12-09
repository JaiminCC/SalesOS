# Sprint 13 test results

Recorded 30 November 2026 after Sprint 13.1. Commands ran in this order and each exited 0.

| Command | Exit |
|---|---|
| `pnpm lint` | 0 |
| `pnpm typecheck` | 0 |
| `pnpm test` | 0 |
| `pnpm check:source` | 0 |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0 |
| `pnpm test:e2e` | 0, 16 passed |

`pnpm test` includes the shared schedule and timezone spec (shared 57), integrations 10, agent-core 6, the database reconciliation, schedule, isolation, and clean-database migration probe, the API suite, and the worker suite. The worker run reported 17 files and 37 tests, including the SIGKILL matrix and the BullMQ stall spec. The web package secret scan passed.

The public-registry command `npm_config_registry=https://registry.npmjs.org node scripts/check-audit.mjs` exited 0 and reported 6 covered advisories. The default CodeArtifact registry has no audit endpoint and the checker exits 1 there. That is a registry limitation, not a suppressed finding.

`pnpm test:e2e` was run again after the analytics export and provenance assertions were added. That run also exited 0 with 16 passed. Verification PNGs under `docs/verification` were restored with `git checkout` and are not part of the diff.

The Ollama acceptance script exited 0. See `docs/SPRINT_13_OLLAMA_ACCEPTANCE.md`.
