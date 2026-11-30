# Agent worker recovery

Job name: `agents.workflow.advance`. Outbox event: `agents.workflow.advance.v1`. The payload includes `userId` and `externalSend: false`.

`processWorkflowWorkerJob` loads the outbox row, advances once, and marks the outbox `PROCESSED`. `TENANT_SUSPENDED` and `PERMISSION_REVOKED` are rethrown so the outbox stays pending. The return value is `{ done: true, externalWrites: 0 }`.

Checkpoints used by the kill test:

- `before-claim` prints `checkpoint` before the transaction.
- `during-step` prints inside the transaction and then waits until SIGKILL. PostgreSQL rolls the transaction back.
- `after-step` prints after the transaction commits.

`apps/worker/src/workflow-kill.spec.ts` kills a child with SIGKILL during the step and after the commit. The during-step kill leaves zero artifacts. The after-step kill leaves one artifact for `knowledge`, and a later advance does not insert a second knowledge artifact.

The same spec calls the handler twice. That is simulated repetition. When `REDIS_URL` is set, it also enqueues two BullMQ jobs with different job ids on a dedicated queue and checks that the knowledge artifact is still one and that mailbox send attempts stay zero.

Sprint 12.1 adds three separate checks. `workflow-lease.spec.ts` sleeps past a 40 ms lease, lets a second actor commit, and rejects the first actor with `LEASE_LOST`. `workflow-redelivery.spec.ts` SIGKILLs a BullMQ worker inside `during-step` and lets a second worker on queue `wf-stall-*` persist one artifact. `workflow-matrix.spec.ts` kills cases A through N and requires every case, including C, to be `PASS`. Case C holds a local model HTTP request before the kill. See `docs/AGENT_MODEL_HTTP_KILL_RECOVERY.md`.

After that, a suspended tenant and a suspended membership both fail the next advance.
