# Lease expiration recovery

`advanceWorkflow` still claims and commits inside one transaction, so a lease cannot expire during that call. The separate functions are `claimWorkflowLease`, `recoverExpiredLeases`, and `commitWorkflowLease`.

Claim sets the step to `RUNNING`, sets `lease_until`, increments `lease_version`, increments `consumed_steps`, and inserts one usage reservation. Recover selects `RUNNING` steps whose `lease_until` is in the past and that have no artifact. It deletes the reservation, decrements `consumed_steps`, increments `lease_version`, and returns the step to `PENDING`. Commit requires the same `lease_version` and a lease that is still in the future. Otherwise it throws `LEASE_LOST` before writing.

`workflow-lease.spec.ts` uses a 40 ms lease and a 60 ms sleep. Worker A claims the only step. Recover releases it. Worker B claims that same step and commits one artifact. Worker A's late commit throws `LEASE_LOST`. The run's `consumed_steps` is 1. Mailbox send attempts are 0.

This is not a second call to the same handler and not a replacement hold.
