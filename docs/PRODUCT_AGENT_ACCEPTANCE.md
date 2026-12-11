# Product agent acceptance

Eight specialist routes exist in `AGENT_SCREENS`:

1. `LEAD_DISCOVERY`
2. `LEAD_QUALIFICATION`
3. `CAMPAIGN_STRATEGY`
4. `EMAIL_CONVERSATION`
5. `WHATSAPP_CONVERSATION`
6. `MEETING_SCHEDULING`
7. `PRODUCT_KNOWLEDGE`
8. `COMPLIANCE_POLICY`

`workflows.spec.ts` and `agents.spec.ts` passed in the final suite (4 tests, exit 0). They open the control center, builder, inspector, and domain records, and they keep external actions blocked. The agent desks were not edited. Not every specialist input combination was repeated, so those eight screens stay PARTIALLY_FUNCTIONAL.

On 11 December 2026, `curl` to `http://127.0.0.1:11434/api/tags` could not connect. Real-model acceptance is `REAL_MODEL_NOT_EXECUTED`. No model was downloaded. Fixture output is not reported as model execution.

Each specialist screen is `SCREEN_VERIFIED` and `WORKFLOW_FIXTURE_VERIFIED` by `agent-fixtures.spec.ts`. None is `REAL_MODEL_VERIFIED`. Domain artifacts are whatever that fixture's tool persists. The fixtures are not externally autonomous.

External tools stay blocked. Approval is not treated as delivery.
