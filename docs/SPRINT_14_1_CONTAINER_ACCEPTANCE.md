# Sprint 14.1 container acceptance

Recorded 9 December 2026 from `node scripts/acceptance-stack.mjs`, exit 0. The project was `salesos-sprint141`. Both Compose projects were removed with `down -v` at the end. No `salesos-sprint141` container remained.

## Images

The legacy builder produced these images. Docker Compose had previously reported that the buildx plugin is not installed. The build still completed and the containers from these images served the checks below.

| Image | ID | Size |
| --- | --- | --- |
| `salesos-api:sprint141` | `bd726807462b` | 4.25GB |
| `salesos-worker:sprint141` | `8b3af72421c8` | 3.34GB |
| `salesos-web:sprint141` | `ad0a41443a69` | 3.59GB |

The images are large because the migrate toolchain stays in the runtime image for the one-shot migration container. No `.env` file or development database dump is copied in. `.dockerignore` excludes git metadata, env files, dependencies, build output, specs, docs, and Playwright output.

`DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build` is a Prisma generate placeholder in the image build. It is not a runtime secret.

## Boot

| Check | Result |
| --- | --- |
| `GET /health/live` | 200 |
| `GET /health/ready` | 200 |
| Web `/` | 200 |
| Worker log `worker started` | present |
| Worker Postgres | `up` |
| Worker Redis | `up` |
| API, worker, and web user | uid 1000 |
| PostgreSQL host binding | none |
| Redis host binding | none |
| Response headers | `referrer-policy`, `x-content-type-options`, `x-frame-options` |
| `salesos_app` | `rolsuper` false, `rolbypassrls` false |
| `tenant_login_policy` | security definer, owner `salesos_directory` |

Ingress is HTTP on `127.0.0.1:18080`. An earlier attempt to use Caddy internal TLS on `https://127.0.0.1` failed with a LibreSSL `tlsv1 alert internal error`. Public TLS is **UNVERIFIED**. HSTS is not set on the local proxy.

## Application checks on the fresh database

The only tenant names were `Acceptance Tenant`, `Northstar Demo`, and `Sample Agency`.

| Check | Result |
| --- | --- |
| Login and `/auth/me` | 200, 200 |
| Enterprise overview | 200 |
| Analytics overview | 200 |
| Saved report | 201 |
| Billing account and draft invoice | 200, 201 |
| `LOCAL_TEST` save inside the production image | 403 `LOCAL_TEST_PROVIDER_REFUSED` |
| Preference save | 200 |
| Forged sandbox signature | 401 |
| `PAID_VERIFIED` claim with a valid sandbox signature | 409 |
| Valid sandbox payment | `SANDBOX_RECORDED` |
| Invoice after that payment | `PAYMENT_PENDING` |
| Duplicate usage reserve | the second call was a duplicate |
| Platform tenant list for the owner | operator false, 0 tenants |
| Outbox foundation ping | `SUCCEEDED` |

The production image did not send email, WhatsApp, or a calendar write. No payment credential was configured.

## Failure injection

| Case | Result |
| --- | --- |
| A. API container restart | ready returned 200 again |
| B. Worker `SIGKILL`, then a new outbox ping | `SUCCEEDED` after the replacement worker started |
| C. Redis stopped | ready 503, then recovered |
| D. PostgreSQL stopped | ready 503, then recovered |
| E. Worker restart during report generation | **NOT_EXECUTED**. Report save is an API request and returned 201. No worker-owned report job was killed. |
| F. Outbox relay interruption | covered by case B. The killed process is the relay. The new pending row was processed from PostgreSQL. Redis queue contents were not restored. |
| G. Prisma pool recovery | the API became ready again after PostgreSQL returned. This was a reconnect after an outage, not a pool-exhaustion measurement. |
| H. Migration on disposable `postgres:16` without pgvector | exit 1 |
| I. Missing encryption key, with a canary password in the URL | exit 1, canary absent from the output |
| J. Expired session after restart | **NOT_EXECUTED**. The restart recovered health. An aged session was not replayed. |
| K. Duplicate billing meter | the second reserve was idempotent |
| L. Tenant suspended during login | 403, then the fixture tenant was set active again before cleanup |

`SIGTERM` pool closure is implemented in the worker entrypoint. This run demonstrated `SIGKILL` recovery, not a traced graceful drain.
