# Sprint 14.1 implementation plan

Sprint 14.1 closes the local infrastructure gates that Sprint 14 left unverified. It does not add a product feature, edit an applied migration, or authorize a Contabo launch.

## Scope

1. Build `salesos-web`, `salesos-api`, and `salesos-worker` from the existing production Dockerfiles.
2. Boot an isolated Compose project with its own PostgreSQL, Redis, volumes, and test secrets.
3. Apply the forward migrations, then prove the API and worker against a restored copy of that test database.
4. Cover MFA and local OIDC in Playwright without bypassing production checks.
5. Record what was executed and what remains unverified.

## Decisions

- The acceptance project is `salesos-sprint141`. The restore project is `salesos-sprint141-restore`. Neither reuses the development database in `infra-postgres-1`.
- PostgreSQL and Redis publish no host ports. The only published ingress is `127.0.0.1:18080:80`.
- Caddy `tls internal` for `https://127.0.0.1` failed the local handshake. Public TLS stays unverified. The probe uses the HTTP file `infra/Caddyfile.local`. The production `infra/Caddyfile` is unchanged.
- Production images keep `NODE_ENV=production`, so the session cookie stays `Secure`. Browser acceptance stays on the development Playwright servers. Cookie security was not weakened to make the HTTP probe pass.
- `LOCAL_TEST` is refused by application code when `NODE_ENV=production`. The applied SQL function was not edited.
- Sandbox billing can record `SANDBOX_RECORDED` and move an issued invoice to `PAYMENT_PENDING`. It cannot write `PAID_VERIFIED`.
- `tenant_login_policy` stays `SECURITY DEFINER`, owned by `salesos_directory`, with execute granted to `salesos_identity`.
- The acceptance user is activated with SQL inside the isolated database because production refuses `MAIL_MODE=capture`. That activation is a fixture, not a product bypass.
- Redis and BullMQ contents are not part of the logical backup. Durable recovery is the PostgreSQL outbox.
- Images keep the migrate toolchain so the one-shot migration container can run. They are large for that reason.

## Out of scope

No commit, no push, no Contabo start, no live payment, no live email, WhatsApp, or calendar write, and no connection to Entra or Google.
