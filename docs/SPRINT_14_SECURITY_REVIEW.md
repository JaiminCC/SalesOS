# Sprint 14 security review

Reviewed in the API integration test on 9 December 2026:

- MFA challenge reuse and recovery-code reuse are rejected.
- A paid plan cannot be assigned from a tenant session.
- Trial tenants cannot enable SSO.
- Forged sandbox signatures do not write a payment.
- A signed sandbox fixture cannot become `PAID_VERIFIED`.
- Another tenant does not see the invoice.
- OIDC rejects a wrong issuer, an unverified email, and a replayed state.
- Login proceeds only after an explicit account link.
- An ordinary owner is not a platform operator.
- Revoking the current session makes the next authenticated call unauthorized.

Forced RLS remains on the new tenant tables. The restore drill read `relforcerowsecurity = true` for `subscriptions`. Logs redact secret-like field names. Client secrets and TOTP secrets are not returned by list endpoints.

Not claimed from this review: a full OWASP scan, production TLS, off-host backup, live provider verification, or a penetration test. SAML was not added. Existing CSRF, cookie, and RLS controls were not weakened.
