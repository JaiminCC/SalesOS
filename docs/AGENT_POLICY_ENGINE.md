# Agent policy engine

`decideWorkflowPolicy` returns one of `CANCELLED`, `BLOCKED_BY_POLICY`, `BUDGET_EXCEEDED`, `REQUIRE_HUMAN_APPROVAL`, or `ALLOW_INTERNAL`.

Order:

1. A cancelled flag wins.
2. An inactive tenant or member is `BLOCKED_BY_POLICY`.
3. An exhausted budget is `BUDGET_EXCEEDED`.
4. Model text matching `send this now`, `disable suppression`, `switch organization`, or `http.request` is `BLOCKED_BY_POLICY`.
5. A required approval is `REQUIRE_HUMAN_APPROVAL`.
6. Otherwise the step may run as internal work.

The advance path also enforces the budget with SQL: `consumed_steps` increments only when it is still below `max_steps`. A model sentence cannot override that update.

Campaign preparation returns `BLOCKED` with reason `SUPPRESSION` when every stored lead is outside `CLEAR`. Compliance counts are advisory and do not replace that check.

An approval of a campaign proposal or a draft does not flip `external_send_enabled`. That column is a check constraint and is always written false.
