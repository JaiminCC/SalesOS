# Sprint 14 final acceptance

**Local Sprint 14: PASS. Production launch: NOT READY.**

Sprint 14.1, on 9 December 2026, closed the local image, Compose, restore, MFA browser, and local OIDC gates. The evidence is `docs/SPRINT_14_1_COMPLETION.md`, `docs/SPRINT_14_1_CONTAINER_ACCEPTANCE.md`, and `docs/SPRINT_14_1_RESTORE_ACCEPTANCE.md`.

| Local gate | Result |
| --- | --- |
| Existing product flows | met, Playwright 19 passed |
| Password authentication and session revocation | met, including browser revocation of the current MFA session |
| MFA | met by the API tests and the browser enrollment flow |
| Local OIDC | met by the API tests and the loopback browser flow |
| Security Center | met in Playwright |
| Trial, server-side quota, idempotent usage | met by database, API, and the isolated stack |
| Billing records and forged-payment rejection | met, sandbox left the invoice at `PAYMENT_PENDING` |
| Platform directory hidden from an ordinary owner | met |
| Preferences and unverified integrations | met in Playwright |
| Forced RLS and cross-tenant invoice absence | met, including 0 subscriptions visible to `salesos_app` without a tenant setting |
| Worker SIGKILL and BullMQ redelivery | met by the worker suite and the isolated outbox ping after `SIGKILL` |
| Audit register | met, 0 uncovered advisories on the public registry |
| PostgreSQL backup and isolated restore | met for a fixture database, not off-host |
| API, web, and worker boot on the isolated production images | met |
| API and worker boot on the restored database | met |
| Ollama | not run on 9 December 2026 |
| No external send, calendar write, or live charge | met |

Production launch still requires an authorized deployment, real TLS and DNS, production secrets, an off-host backup and restore, production monitoring, a capacity test on the target host, an approved security review, explicit provider activation, support ownership, a rollback rehearsal on that host, and a go-live decision. None of those were performed. Public TLS is unverified. The local internal HTTPS handshake failed, and the container probe used HTTP on `127.0.0.1:18080`.

The git working tree is dirty on `main` at `b1ed84f`, which matches `origin/main`. Sprint 14 and 14.1 are not committed and were not pushed.
