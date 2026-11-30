# Agent human handoffs

A step can open `agent_handoff_requests` with a reason such as `MISSING_INFORMATION`, `SUPPRESSION`, or `PROVIDER_NOT_CONFIGURED`. The row stores the run, the step key, the owner, a small evidence object, and status `OPEN`.

Resolving a handoff sets `RESOLVED` and `resolved_by`. It does not resume a run and it does not authorize an external action. The response field `resumedExternal` is false.

A missing published product creates a knowledge handoff and still completes that step, so later steps can reach an evidence wait. A campaign whose audience is entirely suppressed blocks that step and records `SUPPRESSION`.
