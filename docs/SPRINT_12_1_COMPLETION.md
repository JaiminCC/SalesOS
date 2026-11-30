# Sprint 12.1 completion

Sprint 12.1 adds the workflow editor, eight specialist screens, domain writes inside the workflow transaction, source provenance, a real lease-expiry handoff, BullMQ stall redelivery, and the SIGKILL matrix A–N.

Forward migrations, both applied:

- `20261130193000_agent_workflow_builder` adds definition revision and max steps, step lease columns, artifact provenance and domain references, and approval expiry.
- `20261130200000_agent_approval_revocation` allows decision `REVOKED`.

`20261130180000_agent_workflows` was not edited.

Validation on the final code:

| Command | Exit |
|---|---|
| `pnpm lint` | 0 |
| `pnpm typecheck` | 0 |
| `pnpm test` | 0 |
| `pnpm check:source` | 0 |
| `NODE_ENV=production pnpm --filter @salesos/web build` | 0 |
| `pnpm test:e2e` | 0, 14 passed |
| Ollama acceptance in `apps/api` | 0 |

`pnpm test` includes the clean migration probe, forced RLS isolation tests, the editor, domain, lease, approval expiry, and revocation checks, the SIGKILL matrix, and the BullMQ redelivery test. One earlier full `pnpm test` failed because the redelivery assertion counted only the `knowledge` step. The stalled job had completed the other root step once. The assertion now requires one artifact and one completed step.

Sprint 12.2 replaced the optional case C result. The matrix now requires `C: PASS`, and Playwright opens the workflow-created campaign, mailbox draft, WhatsApp conversation, and meeting. See `docs/SPRINT_12_2_COMPLETION.md`.

No commit and no push were made. Sprint 13 was not started.

LIVE EMAIL — NOT AUTHORIZED. LIVE WHATSAPP — NOT AUTHORIZED. LIVE CALENDAR WRITES — NOT AUTHORIZED.
