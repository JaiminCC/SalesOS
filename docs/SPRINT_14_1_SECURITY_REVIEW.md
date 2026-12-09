# Sprint 14.1 security review

Reviewed 9 December 2026 against the isolated production images and the Playwright identity tests. This is a local review. It is not approval to launch.

## Identity

`LOCAL_TEST` cannot be saved when the API process is in production. The running image returned 403 `LOCAL_TEST_PROVIDER_REFUSED` for a valid-length client secret. Entra, Google, and generic providers are not enabled by this fixture. SAML is not implemented. The browser test used a loopback identity provider only, and the desk redirects only when the issuer host is `127.0.0.1` or `localhost`.

OIDC callback does not set `salesos_session` for an unlinked subject. It returns `LINK_REQUIRED`. After a verified factor exists, the callback returns `MFA_REQUIRED` and does not set the session cookie. The browser test covered a bad issuer, a replayed state, an unverified email, a second tenant with a missing provider, and a link to a foreign provider id.

MFA enrollment uses a base64url setup key and shows recovery codes once. The browser test rejected a wrong authenticator code and a reused recovery code, then revoked the current session. The enrollment secret was not written to the test log. Production code does not skip MFA.

`tenant_login_policy(uuid)` is `SECURITY DEFINER`, `search_path` is `pg_catalog`, the owner is `salesos_directory`, and execute is granted to `salesos_identity`. The isolated database confirmed `prosecdef` true and owner `salesos_directory`. `salesos_app` is not a superuser and does not bypass row-level security.

## Billing and isolation

A valid sandbox signature for `PAID_VERIFIED` was rejected with 409. The accepted fixture wrote `SANDBOX_RECORDED` and left the invoice at `PAYMENT_PENDING`. The same statuses were present after restore. No live payment credential was configured.

An ordinary owner is not a platform operator. The platform tenant list returned operator false and an empty tenant list. Without `app.tenant_id`, `salesos_app` saw 0 subscription rows. With the acceptance tenant set, it saw 1.

## Runtime

API, web, and worker ran as uid 1000. PostgreSQL and Redis had no host port binding. The invalid-secret container exited 1 and did not print the canary password. A disposable PostgreSQL 16 without pgvector failed migration and was removed.

The production image sets `Secure` on the session cookie because `NODE_ENV=production`. The local ingress is HTTP, so that cookie is not a browser credential on `127.0.0.1:18080`. Browser tests used the development servers. The `Secure` flag was not removed.

Health probes recorded the security headers `referrer-policy`, `x-content-type-options`, and `x-frame-options`. The probe did not record a secret in those header names. A full CORS preflight matrix was not executed. `WEB_ORIGIN` for the stack is the loopback origin.

## Still unverified

Public TLS and DNS, production secrets, off-host backup, production monitoring, a capacity test, live provider activation, and a go-live decision. Ollama was not contacted in this run.
