# Sprint 12 final acceptance

Result: **PASS**.

Sprint 12.2 closed the browser path for workflow-created campaign, email, WhatsApp, and meeting records, and made SIGKILL case C fail unless the model HTTP request is actually in flight. External email, WhatsApp, and calendar writes stay blocked.

What passed:

1. Eight specialist screens load from `workflows/agents/screen`. Playwright opens each one.
2. The builder saves steps, dependencies, approval, and budget on the server. A cycle and `mailbox.send` cannot publish.
3. Published versions stay immutable. A run keeps its version. A second tab gets `STALE_REVISION`.
4. Domain writes go through the workflow transaction. An injected throw rolls back CRM evidence, qualification, campaign, mailbox draft, WhatsApp draft, and meeting proposal. The retry leaves one of each.
5. Playwright opens the workflow-created campaign, mailbox draft, WhatsApp conversation, and internal meeting. Status and provenance match the stored rows. The URL has no database id.
6. Another organization gets 404 for those records. A trace reader does not receive the draft body and gets 403 from the draft API. A suspended member gets 403.
7. `AUTHENTIC` does not turn a fixture, stub, or Gmail/Graph label into `AUTHENTIC_PROVIDER_EVENT`. The browser meeting stays `LOCAL_CAPTURE`.
8. The owner cannot self-approve. Approval does not send. Expired and revoked approvals still fail in `workflow-work.spec.ts`.
9. Lease expiry, BullMQ stall redelivery, and SIGKILL A–N passed. Case C is a required `PASS` from the local held HTTP request.
10. Real Ollama `gemma4:e4b` accepted the campaign-preparation graph, linked a domain artifact, cited the published product text, and sent nothing.
11. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check:source`, the production web build, and `pnpm test:e2e` exited 0. Playwright passed 15 tests.

What remains true:

- The meeting is internal. It has no provider event id and no conference link.
- `GMAIL` and `MICROSOFT_GRAPH` remain `LOCAL_CAPTURE` because no provider verification exists.
- Case C uses a local HTTP fixture. The Ollama acceptance test is the real model run.

LIVE EMAIL — NOT AUTHORIZED. LIVE WHATSAPP — NOT AUTHORIZED. LIVE CALENDAR WRITES — NOT AUTHORIZED. EXTERNAL PROVIDER VERIFICATION — PENDING.

Sprint 13 was not started.
