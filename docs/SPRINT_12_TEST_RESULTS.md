# Sprint 12 test results

Commands were run on 30 November 2026 after migration `20261130180000_agent_workflows` was applied to the local database. Exit codes:

| Command | Exit | Result |
|---|---|---|
| `pnpm lint` | 0 | eslint completed with no findings |
| `pnpm typecheck` | 0 | packages, web, api, and worker |
| `pnpm test` | 0 | shared 52, agent-core 6, integrations 10, database 32, api 38, worker 32, web secret scan passed |
| `pnpm check:source` | 0 | syntax and menu checks passed |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0 | Next.js production build |
| `pnpm test:e2e` | 0 | 13 Playwright tests passed |

The first `pnpm test:e2e` exited 1 because Chromium was not installed in the Playwright browser path. After `playwright install chromium`, the suite exited 1 once because the workflow test matched two Analytics buttons. The selector was limited to the workflow section group. The following full `pnpm test:e2e` exited 0 with 13 passed. Incidental rewrites of `docs/verification/*.png` were restored with `git checkout`.

`pnpm test` includes the clean migration probe, forced RLS isolation, the workflow graph spec, the workflow database spec, the no-send source spec, and the worker SIGKILL spec. API totals were confirmed again with `vitest run` in `apps/api`: 14 files, 38 tests, exit 0.

Workflow evidence inside `pnpm test`:

- Five templates validate. A cycle, `mailbox.send`, `EXTERNAL_WRITE_BLOCKED`, a five-wide fan-out, and invalid model JSON are rejected.
- Policy text cannot override a block, a budget miss, or a required approval.
- Lead research completes, writes no mailbox send attempt, and writes no calendar external link. An injected account sentence is not copied into an artifact.
- An all-suppressed audience blocks campaign preparation. After the lead is cleared, a separate reviewer approves. The creator is rejected. A second approval is a replay. A version published after the run starts does not change `versionId`.
- The composite authentic run stops at approval or external evidence and can be cancelled.
- Two concurrent advances of a one-step run create one artifact.
- An invalid model plan records failed `llm_usage` and creates no workflow version. A valid plan is `MODEL_ACCEPTED`.
- A second tenant cannot inspect the run. A suspended tenant cannot advance.
- SIGKILL during the step rolls the artifact back. SIGKILL after commit leaves one knowledge artifact. A second advance does not duplicate it. Two handler calls and, with Redis running, two BullMQ jobs keep that artifact at one. Mailbox send attempts stay zero. A suspended tenant and a suspended membership fail the next advance.

Real Ollama is recorded in `docs/SPRINT_12_OLLAMA_ACCEPTANCE.md`. It is not part of `pnpm test`.

LIVE EMAIL — NOT AUTHORIZED. LIVE WHATSAPP — NOT AUTHORIZED. LIVE CALENDAR WRITES — NOT AUTHORIZED. EXTERNAL PROVIDER VERIFICATION — PENDING.
