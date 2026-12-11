# Product security regression

This audit did not edit an applied migration, a database role, MFA, OIDC validation, or an external-action gate.

Preserved controls:

- Forced row-level security and tenant policies remain in the existing migrations.
- `salesos_app` is not granted `BYPASSRLS` by this change.
- Qualification and settings no longer persist a signed-in business action in `localStorage`.
- Signed-out visitors no longer mount the live CRM, meeting, WhatsApp, product, or audit desks.
- `LOCAL_TEST` production refusal, sandbox refusal of `PAID_VERIFIED`, and the directory-owned `tenant_login_policy` function were not weakened.

No new exception was added to the audit register. The public-registry audit exited 0 with an empty exception list. No live provider was contacted. No applied migration was edited. The human-override control calls the existing `qualification/override` route and does not authorize an external send.
