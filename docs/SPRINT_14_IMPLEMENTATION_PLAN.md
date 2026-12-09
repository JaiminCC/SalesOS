# Sprint 14 implementation plan

Sprint 14 adds enterprise authentication, a local OIDC test path, subscriptions, entitlements, sandbox billing, platform administration boundaries, and a production-style deployment profile. It reuses the Sprint 2 identity service, the `salesos_identity` role, and forced tenant row-level security.

The critical path was persistence first, then the API, then the signed-in screens. Paid plan assignment and platform tenant listing are denied unless `platform_operators` has an active row. Payment collection, external email, WhatsApp, and calendar writes stay off.

SAML, live Entra, live Google, live payments, off-host backups, and a public launch are outside this implementation. See `docs/PRODUCTION_LAUNCH_CHECKLIST.md`.
