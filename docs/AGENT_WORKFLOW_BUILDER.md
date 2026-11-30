# Agent workflow builder

Route: `/workspace/workflow`, `/workspace/workflow/add`, `/workspace/workflow/view`, and `/workspace/workflow/edit`. Component: `WorkflowBuilder`. The address stores the page and mode. The workflow id is opened through an `agent_workflow` navigation token.

Create blank calls `POST /api/v1/management/workflows/drafts/create` and stores one knowledge step. Create from a template calls `workflows/create`. Both leave an unpublished version.

The editor can add and remove steps, choose a specialist and its allowlisted tool, set one dependency, approval, condition, retries, timeout, failure behavior, and the step budget. Save posts the graph as `graphJson` with the current `revision`. A mismatched revision returns `STALE_REVISION`. A second tab that saves first forces the other tab to reload.

`validateWorkflowGraph` is the publish gate. A cycle, unknown agent, unknown tool, blocked tool, missing dependency, or over-wide graph is stored on the draft and `workflows/publish` rejects it. A published version is not updated. Edit forks the next unpublished version. Clone copies the latest published graph into a new draft definition. Start is enabled only when the definition is `ACTIVE`, and the run pins that published version.

`mailbox.send` is offered in the tool list so the server rejection can be shown. The server returns `EXTERNAL_ACTION_BLOCKED` and the step key. The draft is not executable.
