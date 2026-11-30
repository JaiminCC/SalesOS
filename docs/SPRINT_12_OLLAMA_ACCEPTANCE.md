# Sprint 12 Ollama acceptance

Command, separate from `pnpm test`:

`pnpm exec vitest run --config vitest.acceptance.config.ts src/workflows/workflow-model.acceptance.ts`

Working directory: `apps/api`. Sprint 12.2 rerun exit code: 0. One test passed in about 7 seconds on 30 Nov 2026. `gemma4:e4b` was already loaded. The model is not the production default. The deterministic SIGKILL fixture in `workflow-model-kill.spec.ts` is a different test and is not substituted for this call.

The test called `http://127.0.0.1:11434/api/generate` and asked the model to return the campaign-preparation graph as JSON. The raw response was posted to `POST /api/v1/management/workflows/plans/accept`. The server compiled it. The response was `accepted: true`, model `gemma4:e4b`. A succeeded `llm_usage` row recorded provider `ollama`. The deterministic template was not substituted after a failed compile.

Before start, the test stored one approved knowledge chunk containing `demonstration covers warehouse`, one published product version, and one manual CRM lead. The run used that product and evidence mode `AUTHENTIC`. Inspect stopped at `WAITING_APPROVAL`. At least two specialist types ran. One artifact was a CRM evidence or campaign domain row. One artifact contained the published sentence. No artifact provenance was `AUTHENTIC_PROVIDER_EVENT`. Mailbox send attempts and calendar external links were zero.

This proves `MODEL_ACCEPTED` for the compiled model response. It does not prove customer interest or provider delivery.

LIVE EMAIL — NOT AUTHORIZED. LIVE WHATSAPP — NOT AUTHORIZED. LIVE CALENDAR WRITES — NOT AUTHORIZED.
