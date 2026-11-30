# Sprint 12.2 completion

Sprint 12.2 closes the two gaps left by Sprint 12.1. It does not add a migration and does not change the workflow engine's external-action policy.

Browser acceptance is `workflow domain records open from the inspector` in `apps/web/e2e/workflows.spec.ts`. The test seeds a CRM lead, a mailbox message, a WhatsApp message, a calendar rule, and a meeting type as `LOCAL_CAPTURE` preconditions. Four one-step workflows then create the campaign, mailbox draft, WhatsApp draft, and meeting through `performWorkflowStep`. The inspector button opens each record. The address bar has no database id. A second tab reopens the campaign from the session navigation token. Another organization receives 404 for those ids. A reader with trace access can inspect the run and cannot read the draft body. A suspended member receives 403.

Case C is `apps/worker/src/workflow-model-kill.spec.ts`. A local HTTP server holds `POST /api/generate` and reports that hold on `/status`. The test fails if that signal does not arrive. SIGKILL is required. Lease recovery and one replacement HTTP response then leave one artifact, one campaign, one usage row, and `consumed_steps` 1. The same helper is required `PASS` inside `workflow-matrix.spec.ts`. It does not call real Ollama. The separate Ollama acceptance test is unchanged.

Validation on 30 Nov 2026:

| Command | Exit |
|---|---|
| `pnpm lint` | 0 |
| `pnpm typecheck` | 0 |
| `pnpm test` | 0 |
| `pnpm check:source` | 0 |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0 |
| `pnpm test:e2e` | 0, 15 passed |
| Ollama acceptance in `apps/api` | 0, about 7 seconds |

`pnpm test` includes the clean migration probe, forced RLS tests, domain rollback, lease expiry, BullMQ redelivery, the SIGKILL matrix, and the deterministic model-kill spec. Worker tests: 15 files, 35 tests.

No commit and no push were made. Sprint 13 was not started.

LIVE EMAIL — NOT AUTHORIZED. LIVE WHATSAPP — NOT AUTHORIZED. LIVE CALENDAR WRITES — NOT AUTHORIZED.
