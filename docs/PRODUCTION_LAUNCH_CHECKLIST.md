# Production launch checklist

Local Sprint 14 and 14.1 are not a public launch. The local technical verdict on 9 December 2026 is **PASS**. The product functional audit on 11 December 2026 is **PARTIAL**. Connected-journey acceptance on 11 December 2026 is **PASS**. Full surface coverage remains **PARTIAL**. The Phase 2 release recommendation is **READY FOR COMMIT**. The production launch verdict is **NOT READY**.

| Item | Status |
| --- | --- |
| Password login, logout, reset, and session revocation | verified locally |
| MFA enrollment, challenge, replay rejection, recovery-code reuse, and browser revocation | verified locally |
| Local OIDC state, nonce, issuer, audience, unverified email, replay, and explicit link | verified locally, including the browser fixture |
| `LOCAL_TEST` refused by the production image | verified, HTTP 403 |
| Live Entra, Google, or SAML | unverified |
| Server-side trial, paid-plan denial, quota, and duplicate usage | verified locally |
| Sandbox signature rejection and refusal of `PAID_VERIFIED` | verified on the production image and after restore |
| Live payment collection | blocked |
| Platform directory hidden from ordinary owners | verified locally |
| Forced RLS on new tenant tables | verified by isolation tests and the fixture restore |
| Cross-tenant invoice list | verified by API test |
| Deployment Compose validation | verified on 9 December 2026 |
| Lint, typecheck, unit tests, source check, public audit, and production web build | verified on the Phase 2.3 tree, 11 December 2026, all exit 0. Lint and typecheck were repeated after the final simulation assertion and exited 0. |
| Playwright | The release closeout ran the full suite three times on 11 December 2026 after the lead-meter transaction change. Each run passed 26 tests, skipped 0, retried 0, and exited 0. Durations were 4.4m, 4.4m, and 4.2m. |
| Image build and isolated production-image boot | verified locally |
| API and worker boot against the restored fixture database | verified locally |
| Local fixture backup and restore | verified, not off-host |
| Off-host backup and restore | requiring authorization |
| Production TLS and DNS | unverified, requiring authorization |
| Production secrets | requiring authorization |
| Production monitoring | unverified |
| Capacity test on production hardware | unverified |
| External email, WhatsApp, and calendar writes | blocked |
| Ollama acceptance in this run | `REAL_MODEL_NOT_EXECUTED`. `curl` to `127.0.0.1:11434` exited 7 on 11 December 2026. No model was downloaded. |
| Public go-live | requiring authorization |
