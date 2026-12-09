# Agent performance analytics

`agents.completed` counts run state `COMPLETED`. `agents.failed` counts `FAILED`. `agents.waiting_approval` and `agents.waiting_evidence` are separate and use status `INTERNAL_ONLY`. `agents.handoffs` counts handoff requests still `OPEN`.

A run in `WAITING_APPROVAL` is not completed. A run in `WAITING_EXTERNAL_EVIDENCE` is not failed. The snapshot replaces itself, so a recovered aggregate is not a second successful workflow. Tool-call and budget-exhaustion charts are not derived here. Those events remain on the Agent Control Center.
