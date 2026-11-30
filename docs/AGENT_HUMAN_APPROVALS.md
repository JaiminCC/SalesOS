# Agent human approvals

A step with `approval: required` that would otherwise complete is stored as `WAITING_APPROVAL`. The binding digest is SHA-256 of `versionId:stepKey:contentHash`. The decision starts as `PENDING`.

`decideWorkflowApproval` rejects the run creator with `SELF_APPROVAL`. A second decision on the same digest is `APPROVAL_REPLAY` because the pending row is updated once. The run's `version_id` is not changed, so a newer published version does not retarget the approval.

`APPROVED` marks the step `COMPLETED` and the run `ACTIVE`, then one advance continues dependents. `REJECTED` marks the step `FAILED` with `errorCode REJECTED`. That step is not retried.

This approval does not satisfy the Sprint 7 exact-draft send approval. No send adapter is called.
