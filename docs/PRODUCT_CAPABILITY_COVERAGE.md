# Capability coverage

Click and fill counts are not the coverage denominator. A capability is verified only when a test asserts the expected outcome.

| Module | Discovered surfaces | Browser-verified this phase | Still partial or not executed | Verdict |
| --- | --- | --- | --- | --- |
| CRM | 8 | 8 surfaces have an outcome assertion. The connected contact stores fictional consent, and lead create writes a usage row. | Dismissal of a duplicate does not exist. Overnight windows are rejected on purpose. Not every filter combination was repeated. | Partial |
| Campaigns | 6 | Templates, segments, snapshot membership, sequence publish, template draft, approval, simulation, and analytics rates on the connected campaign | Template clone and archive are not on the screen. Versions stay immutable. Live send stays unauthorized. | Partial |
| AI agents | 15 | 8 specialist screens, each with one labeled fixture. The connected workflow runs three specialist steps and stops for compliance approval. | The fixture is not a model call. Control, builder, and inspector remain on the older suite. | Partial |
| Communications | 15 | Mailbox capture, draft submit, the five-draft persistence test, and a connected local email plus signed WhatsApp fixture with internal drafts. | Live send stays unauthorized. | Partial |
| Meetings | 12 | Both calendar tests passed after slots moved to the next weekday. The connected organization books one internal meeting through to outcome `HELD`. | External calendar writes stay off. | Partial |
| Analytics | 20 | Report save, opportunity, CSV contents, and API values reconciled to SQL for the supported connected-journey metrics | Executive, funnel, and other section filters were not repeated on this organization. | Partial |
| Enterprise | 30 | Viewer suppression denial, session revocation, the single trial subscription, and Security Center usage for `crm.leads` | SSO, platform administration, and preference effectiveness were not repeated. Payment collection stays off. | Partial |

Verified capability keys are in `docs/acceptance/product-capabilities.json`. Surface status is in `docs/acceptance/product-surfaces.json`. Counts are in `docs/acceptance/product-coverage.json`.

Provider-dependent capabilities remain `REQUIRES_LIVE_PROVIDER` or `INTENTIONALLY_DISABLED`: live email, live WhatsApp, external calendar writes, payment collection, and a real model. Ollama was unavailable (`curl` exit 7). That result is `REAL_MODEL_NOT_EXECUTED`.

Phase 2.3 evidence is in `docs/PRODUCT_PHASE_2_3_COMPLETION.md`. Product stability is **PASS**. The connected core business journey is **PASS**. Full product surface coverage stays **PARTIAL**. The Phase 2 release recommendation is **READY FOR COMMIT**. Production launch stays **NOT READY**.
