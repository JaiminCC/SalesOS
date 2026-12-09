# Production launch checklist

Local Sprint 14 and 14.1 are not a public launch. The local verdict on 9 December 2026 is **PASS**. The production launch verdict is **NOT READY**.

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
| Lint, typecheck, unit tests, source check, public audit, and production web build | verified locally on 9 December 2026 |
| Playwright | verified locally, 19 passed |
| Image build and isolated production-image boot | verified locally |
| API and worker boot against the restored fixture database | verified locally |
| Local fixture backup and restore | verified, not off-host |
| Off-host backup and restore | requiring authorization |
| Production TLS and DNS | unverified, requiring authorization |
| Production secrets | requiring authorization |
| Production monitoring | unverified |
| Capacity test on production hardware | unverified |
| External email, WhatsApp, and calendar writes | blocked |
| Ollama acceptance in this run | unverified |
| Public go-live | requiring authorization |
