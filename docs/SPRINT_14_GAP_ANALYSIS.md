# Sprint 14 gap analysis

Before this sprint, password login, sessions, invitations, RBAC, and audit already existed. MFA and OIDC routes did not. Enterprise screens rendered the demonstration component even after sign-in. There was no plan catalog, subscription, invoice, or entitlement check. `infra/docker-compose.prod.yml` ran only PostgreSQL and Redis.

This sprint fills those product paths for local use. Remaining gaps:

- SAML is not implemented.
- Entra, Google, and generic OIDC can be stored only as `CONFIGURED_UNVERIFIED`.
- No payment provider is live. Sandbox events cannot become `PAID_VERIFIED`.
- Docker images were not built or started in this run.
- The backup drill restored into a local container. It did not copy data off the host.
- Queue contents in Redis were not restored. Durable work remains in the PostgreSQL outbox.
- Ollama was not exercised in this run.
- A public production launch was not performed.
