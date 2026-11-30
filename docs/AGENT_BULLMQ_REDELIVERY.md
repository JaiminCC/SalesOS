# BullMQ redelivery

`workflow-redelivery.spec.ts` uses Redis only when `REDIS_URL` is set. The queue name is `wf-stall-` plus a random suffix. It is not a production queue.

The child process enqueues `agents.workflow.advance` and runs a BullMQ worker whose handler calls `advanceWorkflow` with pause `during-step`. That pause holds the database transaction open. The parent SIGKILLs the child after `checkpoint`. The open transaction rolls back. The parent then starts a second worker with `lockDuration` 1000 ms, `stalledInterval` 500 ms, and `maxStalledCount` 3. That worker calls `processWorkflowWorkerJob`.

The test waits until the run has exactly one artifact and exactly one completed step. The job reaches `completed`. Which root step completes depends on step read order. The killed attempt does not leave a second artifact. Mailbox send attempts stay zero.

Two direct handler calls in `workflow-kill.spec.ts` are a different check. They are not this stall test.
