# Multi-agent orchestration

A run advances one ready step at a time. A step is ready when it is `PENDING` and every key in `dependsOn` is `COMPLETED`. Independent nodes can be selected on successive advances. The start path drains up to 16 advances in the API process. A worker job advances once and marks its outbox row `PROCESSED`.

The run row is locked with `SELECT FOR UPDATE`. The step claim is `updateMany` from `PENDING` to `RUNNING` and increments `attempt` and `leaseVersion`. A second worker that loses the claim gets `LEASE_LOST` or finds the run no longer `ACTIVE` and returns without writing.

Terminal run states are `COMPLETED`, `FAILED`, `CANCELLED`, and `BUDGET_EXCEEDED`. Waiting states are `WAITING_APPROVAL`, `WAITING_EXTERNAL_EVIDENCE`, and `PAUSED`. A later advance on a non-active run is a no-op.

Pause stops new scheduling by leaving the run `PAUSED`. Resume sets it `ACTIVE` and the next advance rechecks the tenant and the membership. Cancel marks future steps `CANCELLED` and does not reverse a committed artifact. Retry is allowed only for a `FAILED` step whose error is not `REJECTED` and whose attempt is at most 2. If the artifact already exists, retry marks the step `COMPLETED` instead of repeating the mutation.
