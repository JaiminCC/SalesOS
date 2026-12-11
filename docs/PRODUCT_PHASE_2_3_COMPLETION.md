# Phase 2.3 completion

**PRODUCT STABILITY: PASS.**

**CONNECTED CORE BUSINESS JOURNEY: PASS.**

**FULL PRODUCT SURFACE COVERAGE: PARTIAL.**

**PHASE 2 RELEASE RECOMMENDATION: READY FOR COMMIT.**

**PRODUCTION LAUNCH: NOT READY.**

The product functional audit stays **PARTIAL** because the 106 discovered surfaces are not all covered by outcome assertions. The connected journey on one organization is a separate result, and that journey passed.

Phase 2.3 kept the Phase 2, 2.1, and 2.2 tree, including `IDENT-001`, `MAIL-001`, and `CAL-001`. It extended `apps/web/e2e/connected-journey.spec.ts` so the remaining business stages use `SalesOS Phase 2.1 Acceptance {stamp}` and the same product, company, contact, lead, and campaign. The stage record is `docs/PRODUCT_CONNECTED_JOURNEY_FINAL.md`.

`METER-001` is fixed in one tenant transaction. `createLead` checks that the tenant is active, opens or reads the trial, checks the `crm.leads` entitlement, takes the tenant usage lock, and checks the quota before inserting the lead. The `COMPLETED` meter row is inserted in that same transaction, with the lead id as the source event. If the lead insert or the meter insert throws, PostgreSQL rolls both back. A second call with the same source event finds the `COMPLETED` row and does not add usage or another lead. A `RESERVED` row for that source event is completed without a second amount. Two concurrent creates share `pg_advisory_xact_lock` on `tenant:crm.leads`, so the second sees the first commit before its own quota check. A suspended tenant is refused before either row is written. The meter table still has no subscription foreign key. `createLead` has no HTTP idempotency key, so a repeated request is a new lead and a new source event. The standalone `reserveUsage` helper remains a separate transaction and is not the lead-create path. Evidence: `packages/database/src/lead-meter.spec.ts`.

`PAGE-001` stays open at P3. Open P0: 0. Open P1: 0. Open P2: 0.

`curl` to `127.0.0.1:11434` exited 7. Real-model acceptance is `REAL_MODEL_NOT_EXECUTED`. No model was downloaded. The campaign draft in the journey is a deterministic template render (`acceptedModel` false, `model_provider` null). Live email, WhatsApp, calendar writes, and payment collection stayed off. No migration was edited. Dockerfiles were not changed, so the Sprint 14.1 container boot was not repeated. `node scripts/validate-deployment.mjs` exited 0.

The release closeout on 11 December 2026 re-ran install, database setup, lint, typecheck, unit tests, source check, the production web build, the npm audit check, and deployment configuration. Each exited 0. Database tests are 53, including 9 lead-meter tests. Because the lead transaction changed, the full Playwright suite was run three more times: 26 passed, 0 failed, 0 skipped, 0 retries, durations 4.4m, 4.4m, and 4.2m. The connected journey ran in each of those runs. Auth-flow screenshots rewritten by the suite were restored. `docs/verification/product-phase-2-1/` was kept.

The local release commit is the Phase 2 closeout. It was not pushed. Production launch stays **NOT READY**.
