# Agent execution context

The actor is `{ tenantId, userId }` taken from the authenticated session. `withTenant` sets `app.tenant_id` for the transaction. Tool code never reads a tenant id from model output.

`assertGate` calls `tenant_is_active` and requires an `ACTIVE` membership. A suspended tenant raises `TENANT_SUSPENDED`. A missing or inactive membership raises `PERMISSION_REVOKED`. Both are checked again on every advance, pause, resume, cancel, retry, and approval.

The inspector returns step keys, states, artifact type, origin, and content hash. It does not return artifact bodies, prompts, or secrets. A caller in another tenant receives `NOT_FOUND` because the row is filtered by the session tenant.

A user who could see workflow metadata does not receive mailbox or WhatsApp bodies through this inspector. Conversation steps store a short draft string and a count, not the source message.
