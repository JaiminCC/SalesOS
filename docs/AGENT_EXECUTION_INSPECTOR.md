# Agent execution inspector

The inspector is a section of Agent Control. It loads `workflows/inspect` and shows:

- run state
- consumed steps and the max
- evidence mode
- `externalSend: BLOCKED_BY_POLICY`
- each step's agent, key, and state
- each artifact's type and origin

Pause is offered for `WAITING_EXTERNAL_EVIDENCE`. Resume is offered for `PAUSED`. Cancel is offered when the caller has `agents.cancel`. Approve is offered when the caller has `agents.approvals.review` and a step is `WAITING_APPROVAL`.

The view refreshes after each control by calling inspect again. It does not poll continuously. It does not show prompts, credentials, or another tenant's rows.

The existing Execution Inspector page for supervisor runs is unchanged.
