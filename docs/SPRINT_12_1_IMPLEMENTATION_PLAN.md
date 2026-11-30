# Sprint 12.1 implementation plan

Sprint 12.1 extends the existing workflow engine. It does not replace the supervisor, the model gateway, or migration `20261130180000_agent_workflows`.

| Gap | UI | API | Database | Worker | Tool | RBAC | Test |
|---|---|---|---|---|---|---|---|
| Editable graph | `WorkflowBuilder` at `/workspace/workflow` | `workflows/drafts/*`, `workflows/clone`, `workflows/versions` | Unpublished version plus `revision` | Not used for editing | Allowlist checked by `validateWorkflowGraph` | `agents.workflows.manage`, `agents.workflows.create`, `agents.read` | `workflow-editor.spec.ts`, Playwright builder |
| Eight screens | `AgentWorkspace` page ids `agent-discovery` through `agent-compliance` | `workflows/agents/screen` | Reads steps and artifacts for one agent type | None | Directory tools only | `agents.read` | Playwright opens each screen |
| Domain writes | Inspector "Open domain record" | Existing campaign, mailbox, WhatsApp, and calendar reads | Same transaction as the artifact | Advance and lease commit call `performWorkflowStep` | Existing internal tools | Existing domain permissions | `workflow-domain.spec.ts` |
| Provenance | Inspector prints the stored class | Server derives it | `agent_context_artifacts.provenance` | None | `classifyStoredEvidence` | Not client-set | Shared spec and domain spec |
| Lease expiry | Not a screen | None | `lease_until`, `lease_owner`, `lease_version` | `claimWorkflowLease`, `recoverExpiredLeases`, `commitWorkflowLease` | None | Active membership | `workflow-lease.spec.ts` |
| BullMQ stall | None | None | One artifact after redelivery | Isolated queue `wf-stall-*` | None | Worker role | `workflow-redelivery.spec.ts` |
| SIGKILL A–N | None | None | Rollback with the open transaction | `workflow-crash.ts` | Domain tools for G–K | Worker role | `workflow-matrix.spec.ts` |

Publish and start still call `validateWorkflowGraph`. A rejected graph can be saved as a draft and cannot be published or started.
