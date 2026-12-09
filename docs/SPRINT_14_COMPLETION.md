# Sprint 14 completion

**Local verdict: PARTIAL. Production launch: NOT READY.**

Sprint 14 adds enterprise identity, a local OIDC test provider, subscription and sandbox billing, platform boundaries, integration configuration, and deployment/backup tooling on top of the Sprint 13 tree at `b1ed84f`. The working tree is uncommitted. Nothing was pushed, deployed, or switched to live payment collection or external sending.

## What is implemented

- Password login still opens a session when the user has no verified MFA factor. A verified factor returns a short-lived challenge instead of a cookie. Logout, reset, session revocation, and membership suspension remain on the existing identity role.
- TOTP enrollment, confirmation, verification, replay rejection, hashed recovery codes, and disable-with-password are implemented. Secrets are encrypted. Recovery codes are stored as hashes.
- OIDC login is enabled only for an ENABLED `LOCAL_TEST` provider. Entra, Google, and generic providers can be stored as `CONFIGURED_UNVERIFIED` and cannot start login. Linking is explicit. Unverified email claims are rejected. SAML is not implemented.
- Plans `FREE_TRIAL`, `STARTER`, `GROWTH`, `BUSINESS`, and `ENTERPRISE` are versioned catalog rows. A tenant receives a lazy 14-day trial. Assigning any other plan requires a platform operator. Entitlement checks and usage reservations run in PostgreSQL under the tenant transaction. Duplicate source events do not create a second meter row.
- Billing accounts, draft invoices, issued invoices, and sandbox payment events persist. A sandbox adapter can record `SANDBOX_RECORDED`. It cannot write `PAID_VERIFIED`. Forged signatures are rejected.
- The signed-in Security Center, billing, preferences, integrations, operations, platform, and incident screens call the management API. Ordinary organization membership does not list the platform tenant directory.
- Integration rows stay `NOT_VERIFIED` and disabled. `external_send_enabled` does not authorize email, WhatsApp, or calendar writes.
- `infra/docker-compose.prod.yml` keeps PostgreSQL and Redis off published ports, pins Caddy `2.8.4`, and runs application containers as `node`. `scripts/validate-deployment.mjs` checks that statically. Images were not built and the stack was not started.
- `scripts/backup-drill.mjs` completed one local isolated restore. See `docs/BACKUP_AND_RESTORE.md`. Redis queue contents were not restored.

## Migrations

- `packages/database/prisma/migrations/20261209150000_enterprise_readiness`
- `packages/database/prisma/migrations/20261209153000_enterprise_identity_grants`

The second migration grants the identity role access to MFA rows and the directory role a login-policy function. `salesos_directory` stays `NOLOGIN` and is not given broader table access.

## Why the local verdict is partial

Local acceptance item 18 requires the API, web, and worker to boot under the production-style configuration. That boot was not run. The restore drill also stopped after SQL checks. It did not start the API or worker on the restored database. Those two gaps are recorded in `docs/PRODUCTION_LAUNCH_CHECKLIST.md`.

Browser coverage does not repeat every MFA and OIDC negative case. Those cases passed in the API integration tests.

## What stays closed

Live payment collection, external email, WhatsApp sends, calendar writes, live Entra or Google login, SAML, and off-host backup remain closed. A local partial result is not a public launch.
