# Agentic architecture

The supervisor remains the model-backed planner for a single agent run. Sprint 12 adds a workflow layer that can ask the model for a graph and then execute that graph with deterministic specialist steps.

```text
Operator
  -> Agent Control Center
  -> management API
  -> workflow definition and immutable version
  -> workflow run
  -> BullMQ agents.workflow.advance
  -> one specialist step
  -> typed artifact
  -> policy decision
  -> optional approval or handoff
```

A model may propose nodes. `compileModelPlan` parses fenced JSON, checks the schema, and `validateWorkflowGraph` rejects cycles, unknown agents, unknown tools, blocked tools, depth above 8, and a dependency band wider than 4. Only a compiled graph can be stored with origin `MODEL_ACCEPTED`.

Specialist execution is `REAL_INTERNAL_EXECUTION` when it uses stored tenant data. A labeled fixture draft is `STUB_TEST`. A missing inbound message is `EXTERNAL_NOT_AUTHORIZED` and the run waits at `WAITING_EXTERNAL_EVIDENCE`. A deterministic template is not labeled `MODEL_ACCEPTED`.

The context envelope is the server actor: tenant id from the session, user id from the session, the run's version id, the step key, and the allowlisted tool. Model text cannot change the tenant or grant a tool.
