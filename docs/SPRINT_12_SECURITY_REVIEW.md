# Sprint 12 security review

Reviewed surface: workflow tables, `packages/database/src/workflow-work.ts`, `workflow-perform.ts`, the management controller, the worker advance job, and Agent Control.

Findings:

- Tenant isolation uses the existing forced `tenant_isolation` policy on every new tenant table. `isolation.spec.ts` compares the live catalog with `TENANT_TABLES` and passed after the migration.
- The actor is the session. Model output is not a tenant or a permission.
- External send tools are absent from the specialist catalog and are rejected by graph validation. The policy row cannot set `external_send_enabled` true.
- Approval is bound to the run version, the step, and the artifact hash. The creator cannot approve. A second decision is a replay. Internal approval does not call a send or calendar write.
- Inspector responses omit artifact bodies. Discovery does not copy free-text CRM fields into the artifact.
- Worker suspension and membership revocation fail closed.
- A killed in-transaction step rolls back. A committed artifact is not duplicated by a second advance or by two BullMQ deliveries.
- No generic HTTP, shell, or SQL tool was added.

Residual risk: the meeting step proposes slots and does not create an internal booking through the calendar domain. An operator still uses the Meetings screen for a hold and a separate reviewer. Workflow draft text is not the Sprint 7 exact-draft send record. Analytics zeros are enforced in the overview function. They are not a substitute for the closed send adapters, which remain in place.

LIVE EMAIL — NOT AUTHORIZED. LIVE WHATSAPP — NOT AUTHORIZED. LIVE CALENDAR WRITES — NOT AUTHORIZED. EXTERNAL PROVIDER VERIFICATION — PENDING.
