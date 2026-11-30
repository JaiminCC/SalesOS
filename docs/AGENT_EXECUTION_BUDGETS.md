# Agent execution budgets

A run has `max_steps` from 1 to 16. The start request, the tenant policy, and the hard cap of 16 are combined with `Math.min`. Each successful claim increments `consumed_steps` in the same transaction as the artifact.

`agent_usage_reservations` is unique on tenant, run, and step, so a retried worker cannot insert a second reservation for the same step.

`agent_execution_policies` stores `max_steps`, `max_model_calls` from 0 to 20, the time zone, and the enabled agent list. `external_send_enabled` cannot be true.

When the increment matches zero rows, the run becomes `BUDGET_EXCEEDED`. Completed artifacts stay. The inspector shows consumed steps and the max. Two concurrent advances of a one-step run produce one artifact. The loser observes the exhausted budget.

Model-call accounting for a proposed plan is the existing `llm_usage` row tied to an `agent_run`. A failed compile still writes that usage with `request_status = FAILED`.
