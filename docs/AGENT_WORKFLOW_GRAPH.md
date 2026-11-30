# Agent workflow graph

A node is `{ stepKey, agentType, tool, dependsOn, approval, sideEffect }`.

`validateWorkflowGraph` rejects:

- fewer than 1 or more than 16 nodes
- a duplicate step key
- an unknown agent
- a tool outside that agent's list
- a blocked tool
- `EXTERNAL_WRITE_BLOCKED`
- a dependency that does not name a node
- a cycle
- depth above 8
- a widest dependency band above 4

`compileModelPlan` accepts an object or a string. A string may be fenced JSON. The parser takes the outermost `{...}` and then runs the same validator. A node missing `stepKey`, `agentType`, `tool`, `sideEffect`, or `approval` makes the whole plan `MODEL_OUTPUT_INVALID`.

The composite template is a chain: knowledge and discovery, then qualification, compliance, campaign approval, email approval, then a meeting proposal. Email does not invent a reply. With `AUTHENTIC` evidence and zero stored mailbox messages, that step waits.
