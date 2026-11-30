# Agent observability

`workflowOverview` groups runs by state and counts open handoffs and steps waiting for approval. It always returns:

- `emailsSent: 0`
- `whatsappSent: 0`
- `externalMeetings: 0`
- `externalSend: BLOCKED_BY_POLICY`

Those zeros are constants. The overview does not read a send table and then present the count as customer engagement.

`agent_execution_events` records the step state and step key. `agent_incidents` records a summary when a run settles `FAILED` or `BLOCKED`. `audit_events` records publish, start, pause, resume, cancel, and approval with `externalSend: false`.

Origins on artifacts distinguish `REAL_INTERNAL_EXECUTION`, `MODEL_ACCEPTED` on the version, `STUB_TEST`, and `EXTERNAL_NOT_AUTHORIZED`. A deterministic template run is not counted as model-accepted output. Model usage is the `llm_usage` row for the plan, including a failed validation.
