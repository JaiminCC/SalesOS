# Sprint 12 implementation plan

Sprint 12 extends the existing supervisor. It does not replace the tool registry, the model gateway, or the Sprint 4 agent runs.

| Requirement | UI | API | Domain | Database | Worker | Tool | Policy | Test |
|---|---|---|---|---|---|---|---|---|
| Eight agents | Agent Control directory | `workflows/directory` | `AGENT_DIRECTORY` | none | none | allowlisted ids | agent type must exist | `workflows.spec.ts` |
| Versioned workflow | Templates form | `workflows/create`, `workflows/publish` | `createWorkflow`, `publishWorkflow` | `agent_workflow_definitions`, `agent_workflow_versions` | none | template graph | graph validation | `workflow-work.spec.ts` |
| Start and inspect | Inspector | `workflows/start`, `workflows/inspect` | `startWorkflow`, `inspectWorkflow` | `agent_workflow_runs`, `agent_workflow_steps` | `agents.workflow.advance` | specialist tools | tenant and membership | workflow and kill specs |
| Artifacts | Inspector list | inspect projection | `performWorkflowStep` | `agent_context_artifacts` | one step per job | typed output | origin label | workflow spec |
| Budgets | Policy | `workflows/policy` | consumed-step reservation | `agent_workflow_runs`, `agent_usage_reservations`, `agent_execution_policies` | retry cannot exceed the reservation | none | `BUDGET_EXCEEDED` | concurrent advance |
| Approvals | Approve step | `workflows/approvals/decide` | `decideWorkflowApproval` | `agent_approval_bindings` | one follow-up advance | none | separate reviewer, digest | self-approval and replay |
| Handoffs | Handoffs | `workflows/handoffs`, `handoffs/resolve` | resolve does not resume an external action | `agent_handoff_requests` | none | none | advisory only | handoff row |
| External block | Reject send tool, analytics zeros | no send route | perform has no send call | policy check `external_send_enabled = false` | `externalWrites: 0` | blocked tool list | `BLOCKED_BY_POLICY` | nosend spec and Playwright |
| Model plan | none in the desk | `workflows/plans/accept` | `acceptModelWorkflow` | `agent_runs`, `llm_usage` | none | compiled graph only | invalid plan is not executed | Ollama acceptance |
| Recovery | none | none | checkpoint inside the transaction | lease and unique artifact | SIGKILL child and BullMQ duplicate jobs | none | suspended tenant and revoked membership fail closed | `workflow-kill.spec.ts` |

CRM, campaigns, mailbox, WhatsApp, and calendar domain APIs stay the authority for their own records. The workflow layer reads them and writes only the internal notes, proposals, and drafts described in `docs/AGENT_CROSS_MODULE_WORKFLOWS.md`.
