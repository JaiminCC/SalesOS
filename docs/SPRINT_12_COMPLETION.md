# Sprint 12 completion

Sprint 12 adds a workflow layer on top of the existing supervisor. The supervisor, tool registry, and model gateway remain.

Delivered:

- Forward-only migration `20261130180000_agent_workflows` with 11 tenant tables, forced RLS, and the existing `tenant_isolation` policy.
- Eight specialist agent types and five immutable workflow templates.
- Server-side graph validation and model-plan compilation.
- Durable runs, steps, artifacts, approvals, handoffs, budgets, and outbox advance jobs.
- Pause, resume, cancel, and retry for eligible failed steps.
- Management APIs under `/api/v1/management/workflows/*`.
- Agent Control at `/workspace/control`, backed by those APIs.
- SIGKILL recovery for an in-flight step and a committed artifact, plus a real two-job BullMQ redelivery when Redis is available.
- Real `gemma4:e4b` plan acceptance, recorded separately.

Not delivered as separate surfaces:

- Eight specialist routes. The directory lists all eight from the API, and the inspector is shared.
- A free-form step editor. Operators start a published template. A custom graph is accepted only when `compileModelPlan` validates model output.
- A canvas. The step list is the graph view.
- An internal calendar booking row from the meeting step. The step proposes local slots and leaves booking to the existing Meetings flow.
- Mailbox or WhatsApp draft rows from the conversation steps. Those steps store workflow artifacts and do not send.

External status is unchanged: live email, live WhatsApp, and live calendar writes are not authorized. Sprint 13 has not started. Nothing was committed.
