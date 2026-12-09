# Enterprise authentication

Password registration, email verification, login, logout, forgot-password, and reset-password stay on `IdentityService`. Login now checks `tenant_login_policy`. When `sso_only` is true, password login returns `SSO_REQUIRED`. When a verified authenticator exists, login returns a five-minute challenge instead of a session cookie. The session is created only after `POST /api/v1/auth/mfa/verify` or `auth/mfa/recover`, with `mfaSatisfied` true.

A member whose memberships are all suspended or whose tenant is inactive receives `MEMBERSHIP_BLOCKED`. Suspension also revokes that member's sessions for the organization. Login, password reset, MFA, and OIDC callbacks use the Redis fixed window and fail closed when Redis is unavailable.

Remember-me still sets the longer absolute session lifetime. Session revocation is `DELETE /api/v1/auth/sessions/:id`. The integration test revokes the current session and the following `/auth/me` call is unauthorized.
