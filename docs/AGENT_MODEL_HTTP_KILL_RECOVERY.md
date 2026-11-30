# Model HTTP kill recovery

Case C no longer depends on real Ollama and can no longer pass as `NOT_EXECUTED`.

`workflow-model-kill.ts` starts a local server on `127.0.0.1`. The first `POST /api/generate` is accepted and not answered. `/status` returns `holding: true` while that response is open. If the test does not observe that signal, it throws. The child uses Node `http.request`, claims the workflow step, and waits on that POST. The parent SIGKILLs the child and requires signal `SIGKILL`.

The claim has already committed, so the kill does not roll the lease back. The test waits until `lease_until` is past, then `commitWorkflowLease` with the old lease version throws `LEASE_LOST`. `recoverExpiredLeases` releases that one step and returns the budget reservation. A second child calls the same server. The server answers with one valid graph. That child compiles it through `acceptModelWorkflow` and commits the recovered step.

The run then has one artifact, one additional campaign, one new `llm_usage` row, and `consumed_steps` 1. A later advance does not add another artifact. Mailbox send attempts and calendar external links stay zero.

`workflow-matrix.spec.ts` calls the same helper and requires `C: PASS` together with A, B, and D–N. The real Ollama acceptance test still calls `gemma4:e4b` and is not this fixture.

This is a real process kill during a real HTTP request. It is not a mocked provider function.
