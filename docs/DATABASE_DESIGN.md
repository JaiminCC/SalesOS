# SalesOS database design

**Status:** Design only. `schema.sql` is not applied by this run, and Prisma is not added.  
**Date:** 4 November 2026  
**Engine:** PostgreSQL 16. Migrations owned by Prisma, with follow-on SQL for RLS, partial unique indexes, and composite foreign keys that Prisma must not "simplify" away.  
**Reference:** `sales-os-docs/Code_Colonies_SalesOS_Developer_Package/schema.sql`. This document is the delta and the operating rules. Where they differ, migrations follow this document and keep the reference constraints.

## 1. Rules that every table follows

- Primary keys are UUID. New rows use UUIDv7 when the database or application can generate it. `gen_random_uuid()` is acceptable in the first migration.
- Tenant-owned tables use composite primary key `(tenant_id, id)` and composite foreign keys `(tenant_id, other_id) → parent(tenant_id, id)`. A row cannot point at another tenant's parent.
- `timestamptz` stored in UTC. The UI formats with the user's IANA zone.
- Optimistic lock column `version` on aggregates that workers and humans edit (accounts, campaigns, leads, conversations, drafts, notes, agent actions).
- JSONB is for provider payloads, ICP documents, and policy constraints. Relationships are columns and foreign keys.
- PII and secrets are ciphertext (`bytea`) plus a key id. Emails that must be deduplicated also store `email_hmac` (HMAC-SHA256 of the normalized address with a tenant HMAC key).
- Application role: `salesos_app`. No superuser, no `BYPASSRLS`, no DDL. Migrations run as `salesos_migrator`.
- Tenant data: `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Policy:

```text
USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
WITH CHECK (same expression)
```

Missing `app.tenant_id` matches zero rows. Inserts without it fail the check.

- Connection use: one interactive transaction, `SELECT set_config('app.tenant_id', $1, true)`, then queries, then commit. Never `SET` at session scope on a pooled connection.
- Platform tables (`tenants`, `users`, credentials, sessions) do not use the tenant policy. They have their own policies: a user reads their user row; membership lookups happen through an explicit security-definer function owned by the migrator, or through a narrow `salesos_auth` role used only by the login path. The API request path after login uses `salesos_app` plus tenant context. This split is mandatory so login can find a user before a tenant is chosen, without giving `salesos_app` a way to scan every tenant's leads.

## 2. Platform schema

These tables are global. They are the identity boundary.

### 2.1 `tenants`

| Column | Notes |
|---|---|
| `id` | PK. |
| `name`, `slug` | Slug unique. |
| `status` | `ACTIVE`, `SUSPENDED`, `DELETED`. |
| `timezone` | IANA. Default from workspace setup, not hard-coded to `Asia/Kolkata` in code. |
| `locale`, `currency` | Display defaults. |
| `settings` | JSONB: quiet hours, retention days, model budget minor units, permitted channels. |
| `automation_status` | `RUNNING` or `PAUSED`. The kill switch. |
| `automation_paused_at`, `automation_paused_by` | Nullable. |
| `created_at` | |

Suspending a tenant is checked in the API and in the worker before external writes. RLS still applies to suspended tenants so data is not leaked during suspension.

### 2.2 `users`

| Column | Notes |
|---|---|
| `id` | PK. |
| `email_hmac` | Unique. Lookup key. |
| `email_ciphertext` | Display email. |
| `display_name` | |
| `password_hash` | Nullable when the user is SSO-only. Argon2id string. |
| `password_changed_at` | |
| `status` | `INVITED`, `ACTIVE`, `SUSPENDED`. |
| `created_at` | |

No plaintext email column.

### 2.3 Credentials and sessions

| Table | Purpose | Key constraints |
|---|---|---|
| `mfa_factors` | TOTP secret ciphertext, `verified_at`, `disabled_at`. | One active TOTP factor per user in MVP. |
| `recovery_codes` | Hash only, `used_at`. | Single use. |
| `sessions` | `user_id`, hashed session token, `expires_at`, `absolute_expires_at`, `revoked_at`, `user_agent`, `ip_hash`, `mfa_satisfied`. | Token hash unique. Revocation is a timestamp, not a delete, until retention cleanup. |
| `password_reset_tokens` | Hash, `expires_at`, `used_at`. | Do not store the raw token. |
| `auth_attempts` | `ip_hash`, `email_hmac`, `succeeded`, `created_at`. | Supports lockout. No password material. |

Session rows are readable by the owning user. Admins revoke sessions inside a tenant by a membership-scoped API that sets `revoked_at`. They do not get a global user dump.

### 2.4 Membership and RBAC

| Table | Purpose |
|---|---|
| `memberships` | `(tenant_id, user_id)` PK, `status` `INVITED` / `ACTIVE` / `SUSPENDED`. |
| `roles` | `(tenant_id, id)`, `name`, `is_system`. Seed Owner, Admin, Manager, Sales, Analyst, Reviewer per tenant. Custom roles allowed with zero permissions until granted. |
| `role_permissions` | `(tenant_id, role_id, permission)`. Permission is a string from the catalog in `docs/ARCHITECTURE.md`. |
| `membership_roles` | `(tenant_id, user_id, role_id)`. |

The prototype's boolean matrix becomes rows. Owner is a system role whose permission set is not editable down to empty in MVP, so a tenant cannot lock itself out without a platform process.

`memberships` is tenant-scoped and has RLS. `roles` and grants have RLS. Creating the first owner happens in a migrator or auth-role transaction that inserts tenant and membership together.

## 3. Tenant configuration

### 3.1 Preferences and security policy

| Table | Replaces |
|---|---|
| `user_preferences` | Preferences screen: display name override, locale, timezone, date and time formats, theme, notification flags, signature, meeting defaults. PK `(tenant_id, user_id)`. |
| `tenant_security_policies` | Security Center: `mfa_required`, `sso_only`, password minimum (floor 12), idle timeout, absolute session hours, lockout threshold. One row per tenant. |

`sso_only` is stored in Phase 2 and enforced when Phase 9 turns a provider on. Until then the API refuses to set `sso_only` true if no provider is verified. The prototype allows the toggle with no provider. That behavior is not copied.

### 3.2 Products, ICP, knowledge

Implemented by forward-only migration `20261104170000_products`. The earlier `SOFTWARE` / `SERVICE` / `HARDWARE` sketch is not the live schema. `CREATE EXTENSION vector` runs in that migration. There is no ANN index. Similarity is exact `vector <=>` cosine distance.

Every table below has composite primary key `(tenant_id, id)` except `embedding_indexes` and `organization_product_defaults`, which are one row per tenant. All seven have `ENABLE` and `FORCE ROW LEVEL SECURITY` and policy `tenant_isolation`: `tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid`. `salesos_app` and `salesos_worker` have `SELECT, INSERT, UPDATE, DELETE`. `salesos_identity` has `REVOKE ALL`. `salesos_outbox` has `SELECT` only on `knowledge_documents (tenant_id, id, status, retain_until, byte_size)`.

| Table | Purpose |
|---|---|
| `products` | Catalog identity. `product_type` is `SOFTWARE`, `PHYSICAL`, `PROFESSIONAL_SERVICE`, `SUBSCRIPTION`, `DIGITAL`, `CUSTOM`, or `OTHER`. `status` is `ACTIVE` or `ARCHIVED`. Tags, markets, and languages are `text[]`. `currency` is `char(3)`. |
| `product_versions` | Immutable published snapshots. Unique `(tenant_id, product_id, version_number)`. `status` is `DRAFT`, `IN_REVIEW`, `APPROVED`, `REJECTED`, `PUBLISHED`, `SUPERSEDED`, or `ARCHIVED`. `revision` is the optimistic concurrency token. `snapshot` JSON holds ICPs, positioning, pricing, and `knowledgeDocumentIds`. |
| `knowledge_documents` | File metadata. Unique `(tenant_id, sha256)` until a deletion tombstone replaces the hash. Status moves through `UPLOAD`, `VALIDATING`, `PROCESSING`, `EXTRACTED`, `INDEXED`, `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `FAILED`, `DELETED`. |
| `knowledge_chunks` | Normalized text with `chunk_index`, optional `page` and `section`. Unique `(tenant_id, document_id, chunk_index)`. |
| `knowledge_embeddings` | `vector(384)` plus a check that `dimensions = 384`. Inserts use raw SQL, not Prisma `create`. |
| `embedding_indexes` | One model and dimension pin per tenant. Status `ACTIVE`. A later provider that disagrees fails the document and writes no vector. |
| `organization_product_defaults` | Organization positioning, pricing, and `knowledge_retention_days` (0..3650). This is a tenant table because `salesos_app` cannot read `tenants`. |

`product_versions_guard` is a `BEFORE UPDATE` trigger. The snapshot may change only when both statuses are `DRAFT`, or on `APPROVED` → `PUBLISHED` when the only JSON change is `knowledgeDocumentIds`. A published row may become `SUPERSEDED`. `SUPERSEDED` and `ARCHIVED` cannot change status. Identity columns cannot change.

ICP, positioning, and pricing shapes are validated by Zod in `packages/shared/src/product.ts`. Countries are `^[A-Z]{2}$`. Languages are `^[a-z]{2}(-[A-Z]{2})?$`. Custom ICP attributes are a record of short strings to string, number, or boolean. There is no industry-specific ICP in code.

`list_due_knowledge_deletions(batch_size)` is `SECURITY DEFINER`, owned by `salesos_outbox`, `search_path = pg_catalog`. `EXECUTE` is granted only to `salesos_worker`. It returns tenant id and document id for rows that are `DELETED`, past `retain_until`, and still have `byte_size > 0`. It does not return content or storage keys.

Scoring weights and the ordered qualification field list from the earlier design are not stored yet. Qualification and discovery questions are string lists on the positioning snapshot. Lead scoring remains a later phase.

### 3.3 Workflows

`sequences` and `sequence_steps` attach to a campaign:

- `sequences`: `(tenant_id, id)`, `campaign_id`, `max_steps`, `stop_on_reply`.
- `sequence_steps`: `position`, `delay_hours`, `channel`, `template_ref`.

The prototype's cadence number becomes `max_steps`. Channels other than `EMAIL` cannot be activated in MVP (API validation), even if the row shape allows `WHATSAPP` later.

## 4. Commercial graph

Unchanged intent from `schema.sql`. Names below are the physical tables.

| Table | Notes |
|---|---|
| `accounts` | Unique `(tenant_id, normalized_domain)` where domain is not null. `status`, `version`. |
| `contacts` | `email_ciphertext`, `email_hmac`, `source_legal_status` (`REVIEW`, `PERMITTED`, `BLOCKED`), `status`. Unique `(tenant_id, email_hmac)` where not null. |
| `source_evidence` | `source_url`, `source_url_hash`, `excerpt`, `source_type`, `license_status`, `observed_at`, `expires_at`, `confidence`. Required for any signal the model is allowed to cite. |
| `campaigns` | `status` `DRAFT` / `ACTIVE` / `PAUSED` / `ARCHIVED`, `daily_send_cap` 0–1000, `approval_mode`, `timezone`, `config` JSONB, `version`. |
| `campaign_products` | Links a campaign to specific `product_version_id`s. |
| `leads` | `campaign_id`, `account_id`, `contact_id` nullable, `state`, `score` 0–100, `score_reasons` JSONB, `owner_user_id`, `version`. |
| `opportunities` | One or more per lead. `stage`, `estimated_value_minor`, `currency`, `next_action_at`. Currency comes from the tenant or the opportunity, not from a rupee formatter. |
| `suppression_entries` | `contact_hash`, `scope`, `reason` (`OPTOUT`, `COMPLAINT`, `HARD_BOUNCE`, `MANUAL`, `LEGAL`). Unique `(tenant_id, contact_hash, scope)`. |

### 4.1 Lead states

`DISCOVERED → RESEARCHED → ELIGIBLE → DRAFTED → APPROVAL_PENDING → CONTACTED → ENGAGED → QUALIFYING → SALES_READY → MEETING_REQUESTED → MEETING_BOOKED → HANDOFF → WON | LOST`.

Terminal from pre-handoff states: `SUPPRESSED`, `DISQUALIFIED`, `ARCHIVED`. `CONTACTED → BOUNCED`. `ENGAGED → HUMAN_OWNED`.

The prototype's `New`, `Research`, `Engaged`, `Qualified`, `Meeting` are view labels over this set. The mapping table lives in `packages/shared` and is covered by a unit test so the Lead Discovery badges do not invent a second lifecycle.

Transitions are a table in code, applied with `UPDATE ... WHERE version = $expected`. A racing worker gets 409.

### 4.2 Conversations and mail

| Table | Notes |
|---|---|
| `conversations` | `lead_id`, `channel`, `state`, `human_owned`, `provider_thread_id`, `version`. |
| `messages` | `direction` `INBOUND` / `OUTBOUND`, `body_ciphertext`, `status`, `provider`, `provider_message_id`, `source_evidence_ids`. Unique `(tenant_id, provider, provider_message_id)` when the provider id is present. |
| `outreach_drafts` | `subject`, `body`, `status`, `facts` JSONB (evidence ids), `approved_by`, `approved_at`, `version`. Editing bumps `version` and clears approval. |
| `qualification_answers` | Unique `(tenant_id, lead_id, field_key)`. `value` JSONB, `source_message_id`, `confidence`. |

Conversation states: `NEW → TRIAGED → AI_ACTIVE → QUALIFYING → MEETING_OFFERED → HUMAN_OWNED | CLOSED`. Opt-out closes the conversation and writes suppression. Human ownership stays until an authorized release.

Outbound message states: `DRAFT → POLICY_CHECKED → AWAITING_APPROVAL → APPROVED → QUEUED → SENDING → SENT → DELIVERED`, plus `REJECTED`, `BLOCKED`, `FAILED_RETRYABLE`, `FAILED_PERMANENT`, `BOUNCED`, `CANCELLED`.

`SENT` requires `provider_message_id` or an explicit `AMBIGUOUS` reconciliation state. The UI label "Sent" is allowed only for `SENT` or `DELIVERED`.

## 5. Meetings, notes, tasks

| Table | Notes |
|---|---|
| `meetings` | `conversation_id`, `status`, `starts_at`, `ends_at`, `timezone`, `provider_event_id`, `buyer_confirmed_at`. |
| `meeting_artifacts` | `artifact_type`, `source`, `provider_id`, `storage_key`, `sha256`, `consent_attested`, `consent_evidence`, `retention_until`, `status`. Unique `(tenant_id, meeting_id, sha256)`. |
| `meeting_segments` | `segment_index`, `speaker_label`, `start_ms`, `end_ms`, `text_ciphertext`, `confidence`. |
| `meeting_notes` | `note_json`, `schema_version`, `review_status`, `generated_model`, `source_artifact_id`. |
| `meeting_action_items` | `evidence_segment_ids`, `confidence`, `status` `NEEDS_REVIEW` or `ACCEPTED`, optional `task_id`. |
| `sales_tasks` | `owner_user_id`, `related_lead_id`, `related_meeting_id`, `source_event_id`, `title`, `status`, `due_at`, `priority`. |

Meeting states follow BRD §10.4, including `NO_TRANSCRIPT` and `PROCESSING_FAILED`. A completed calendar event is not a transcript.

`meeting_action_items.evidence_segment_ids` is an array. The reference SQL says strict foreign keys for that array need a bridge table. Add `meeting_action_item_evidence (tenant_id, action_item_id, segment_id)` in the first notes migration so citations cannot dangle. The array may remain as a denormalized cache or be dropped. The bridge table is the constraint.

Notes JSON fields are those in BRD §29.3. Material claims require `source_segments`. Missing dates stay null.

## 6. Agent persistence

| Table | Notes |
|---|---|
| `automation_policies` | `autonomy_level` `A0`–`A4`, optional `channel`, optional `action_type`, `constraints` JSONB, `version`, `effective_at`. |
| `agent_runs` | `trigger_type`, `source_event_id`, `state`, `model_provider`, `model_name`, `prompt_version`, `input_redacted` JSONB, `started_at`, `finished_at`, `error_code`, `parent_run_id` nullable for replays. |
| `agent_run_steps` | **Added.** `(tenant_id, id)`, `run_id`, `position`, `name`, `status`, `detail_redacted`. This is what Execution Inspector renders. Steps are written by the worker, not by the browser. |
| `agent_actions` | `run_id`, `action_type`, `target_type`, `target_id`, `risk_level`, `policy_version`, `policy_decision`, `state`, `requires_human_approval`, `approved_by`, `due_at`, `attempts`, `idempotency_key` unique per tenant, `payload` JSONB, `outcome` JSONB. |
| `llm_usage` | **Added.** `(tenant_id, id)`, `run_id`, `provider`, `model`, `input_tokens`, `output_tokens`, `cost_minor`, `currency`, `created_at`. Budget checks sum this table. |

Pause is `tenants.automation_status` plus `agent_runs.state = PAUSED`. Resume does not delete actions. It inserts a new attempt or moves `PAUSED → QUEUED` under a compare-and-swap, then policy runs again.

Retries increment `agent_actions.attempts`. `FAILED_FINAL` is set when attempts are exhausted or the error is permanent (suppression, validation, revoked credential). BullMQ dead-letter id is stored on the run's `error_code` / outcome, not as the only copy.

## 7. Integrations and audit

| Table | Notes |
|---|---|
| `integrations` | `kind`, `provider`, `external_account_id`, `credentials_ciphertext`, `key_id`, `status` (`PENDING`, `UNVERIFIED`, `CONNECTED`, `ERROR`, `DISABLED`), `config` JSONB for non-secret fields. Unique `(tenant_id, kind, external_account_id)`. |
| `integration_tests` | **Added.** Each simulated "Test connection" becomes a row: `status`, `error_code`, `started_at`, `finished_at`. No secrets in the error text. |
| `provider_event_receipts` | Unique `(tenant_id, provider, provider_event_id)`. |
| `webhook_endpoints` | **Added.** `url`, `event_types`, `secret_ciphertext`, `enabled`, `status`. URL must be `https`. |
| `webhook_deliveries` | **Added.** `endpoint_id`, `event_id`, `attempt`, `response_status`, `status`. |
| `identity_providers` | **Added for Phase 9.** `protocol` `OIDC` or `SAML`, `status` `DRAFT` / `DISABLED` / `VERIFIED`, issuer, client id, encrypted client secret, domain. `VERIFIED` only after a real test. |
| `audit_events` | Append-only for `salesos_app` (grant `INSERT` and `SELECT`, no `UPDATE` or `DELETE`). `actor_type`, `actor_id`, `action`, `entity_type`, `entity_id`, `payload` JSONB. Payload is redacted. |
| `outbox_events` | `event_type`, `schema_version`, `aggregate_id`, `payload`, `status`, `attempts`, `processed_at`. |
| `idempotency_keys` | PK `(tenant_id, key)`, `route`, `request_hash`, `response`. Same key with a different hash returns 409. |

`integrations.config` is a validated manifest per provider (the nine prototype connectors). Secret field names from the manifest are rejected if they appear in `config`. They belong in `credentials_ciphertext`.

Audit partitions by month can wait until volume requires them. The grant restriction cannot wait.

## 8. Indexes

Ship with the first migration, from the reference plus the new tables:

- `leads (tenant_id, campaign_id, state)`
- `leads (tenant_id, owner_user_id, state)`
- `messages (tenant_id, conversation_id, created_at desc)`
- `outbox_events (status, created_at)` where `status = 'PENDING'`
- `agent_actions (tenant_id, state, due_at)`
- `agent_runs (tenant_id, state, created_at desc)`
- `sales_tasks (tenant_id, status, due_at)`
- `meeting_artifacts (tenant_id, meeting_id)`
- `audit_events (tenant_id, created_at desc)`
- `llm_usage (tenant_id, created_at desc)`
- `sessions (user_id, revoked_at, expires_at)`

Add indexes only with an `EXPLAIN` on the pilot shape (NFR-07: 2 tenants, 10 users, 10k accounts, 1k threads). Do not index every JSONB path in MVP.

## 9. Events

Outbox payload is the BRD envelope: `eventId`, `eventType`, `schemaVersion`, `tenantId`, `aggregateId`, `occurredAt`, `actor`, `correlationId`, `causationId`, `payload`.

Minimum event types: `account.discovered.v1`, `lead.scored.v1`, `draft.approved.v1`, `message.queued.v1`, `message.sent.v1`, `message.received.v1`, `contact.opted_out.v1`, `lead.sales_ready.v1`, `meeting.confirmed.v1`, `conversation.human_taken_over.v1`, `agent.action_proposed.v1`, `automation.paused.v1`, `transcript.ready.v1`.

Payloads carry ids. Workers load bodies under RLS. A job that contains a message body is a defect.

## 10. Retention

Defaults, subject to counsel review (BRD §16.3):

| Data | Default |
|---|---|
| Unqualified research evidence | 90 days |
| Inactive conversation bodies | 12 months |
| Suppression hash | Kept as long as needed to honor the objection |
| Audit | 12 months, then archive. Not silently deleted if a legal hold exists. |
| Transcripts | Tenant setting, proposal 90 days, separate from notes. |

Deletion workflow writes an audit event, removes primary ciphertext, and enqueues derivative cleanup (chunks, storage objects, webhook payloads). Suppression rows remain.

## 11. Seed data

Development seed creates two tenants with unrelated products (BRD AT-18). Names are obviously fake. Code Colonies may exist as an optional third seed behind a flag for the founder's pilot. It is not the only seed, and no query special-cases its slug.

The current `components/data.js` companies move into `packages/database/fixtures/demo` for demo mode only. API mode tests use factories, not those companies.

## 12. Prisma operating notes

- Models use `@@id([tenantId, id])` for tenant tables.
- A repository helper `withTenant(tenantId, fn)` is the only supported way to query tenant data. It runs `set_config('app.tenant_id', tenantId, true)` inside `prisma.$transaction`, so the setting ends when the transaction commits or rolls back.
- Runtime clients use Prisma 7.10.1, `@prisma/client` 7.10.1, and `@prisma/adapter-pg` 7.10.1. Each `createPrismaClient(databaseUrl)` call owns a `pg` pool (`max` 10, idle timeout 30 seconds, connection timeout 10 seconds, `allowExitOnIdle`) and passes that pool to `PrismaPg` with `disposeExternalPool: true`. There is no statement timeout, so analytics and migrations are not cut off by the adapter.
- The schema datasource no longer embeds `url = env("DATABASE_URL")`. CLI migrate and introspection read `DATABASE_URL` from `packages/database/prisma.config.ts`. Application code never uses that URL for tenant queries.
- The generator remains `prisma-client-js`, which Prisma 7.10.1 still generates into `@prisma/client`. Call sites keep importing `Prisma` and `PrismaClient` from `@salesos/database`.
- CI migration test boots Postgres, applies Prisma migrations and the RLS SQL, then asserts every tenant table has `relrowsecurity` and `relforcerowsecurity`.
- A second test connects as `salesos_app`, omits `app.tenant_id`, and expects zero lead rows.
- A third test sets tenant A and requests an id from tenant B and expects zero rows.
- The adapter connection itself is checked: `current_user` is `salesos_app`, `salesos_worker`, or `salesos_identity` for that pool, and `rolbypassrls` is false. After the transaction, `current_setting('app.tenant_id', true)` is empty.

No migration in this repository is approved until those three tests exist. The reference `schema.sql` may be used as the starting DDL review, then folded into versioned migrations. It is not executed by hand against production.

## 13. CRM tables (Sprint 5)

Migration `20261105160000_crm_leads` adds the tenant tables listed in `packages/database/src/tenant-tables.ts` from `crm_accounts` through `crm_contact_policies`. Each has `ENABLE` and `FORCE ROW LEVEL SECURITY` and the `tenant_isolation` policy. Grants go to `salesos_app` and `salesos_worker`, not `salesos_identity`.

`crm_accounts.domain` is unique per tenant among rows that are not archived. `crm_leads` is unique per tenant, account, and product among rows that are not archived, so the same company can have a lead for another product. `crm_contacts` stores email and phone as ciphertext, HMAC, and a short hint. `crm_suppressions` stores an HMAC and hint, not the raw address. `crm_discovery_candidates` stay separate from `crm_leads` until a person creates a lead. `crm_qualifications` keeps each score, the scoring version, the weights, and the explanation. `crm_takeovers` is human communication control. `crm_assignments` is ownership. Reassignment does not close a takeover. `agent_runs.lead_id` is optional and points at `crm_leads`.

Records that support suppression, consent, or audit are archived. They are not hard-deleted by the CRM API.

Migration `20261105170000_member_assignable` adds `member_is_assignable(uuid, uuid)`. It is owned by `salesos_directory`, uses `search_path = pg_catalog`, and returns true only when the user is `ACTIVE`, the membership in that tenant is `ACTIVE`, and the tenant is `ACTIVE`. `EXECUTE` is granted to `salesos_app` and `salesos_worker`. `SELECT` on `users` is granted to `salesos_directory` only.

Migration `20261105171000_contact_owner` adds `crm_contacts.owner_user_id`. Company and lead owner columns already existed.

Migration `20261105180000_assignment_lock` adds `lock_member_for_assignment(uuid, uuid)` and `crm_work_leases`. The lock function is `VOLATILE`, `SECURITY DEFINER`, owned by `salesos_directory`, and granted to `salesos_app` and `salesos_worker`. It locks the tenant, user, and membership rows, then calls `member_is_assignable`. `end_member_ownership` and the status triggers on `memberships`, `users`, and `tenants` end open assignments and clear current owners when status leaves `ACTIVE`. Those triggers are executable by `salesos_identity`. `salesos_app` cannot execute `end_member_ownership` and still cannot read `users`. `UPDATE` on the identity rows used for `FOR UPDATE`, and `SELECT`/`UPDATE` on the four CRM owner tables, are granted to `salesos_directory` only. `crm_takeovers` is not in that grant. `crm_work_leases` has forced row-level security and the `tenant_isolation` policy.

## 14. Mailbox tables (Sprint 6)

Migration `20261105190000_mailbox` adds `mailbox_connections`, `mailbox_access`, `mailbox_oauth_states`, `mailbox_sync_cursors`, `mailbox_threads`, `mailbox_messages`, `mailbox_attachments`, `mailbox_thread_links`, `mailbox_ai_analyses`, `mailbox_drafts`, `mailbox_draft_versions`, `mailbox_approvals`, `mailbox_send_attempts`, `mailbox_delivery_events`, `mailbox_sync_events`, and `mailbox_webhook_receipts`. Each has forced row-level security and `tenant_isolation`. `lookup_mailbox_oauth_state(text)` is `SECURITY DEFINER`, owned by `salesos_directory`, and granted to `salesos_app`. Connections default `live` and `sending_enabled` to false. Message identity is unique per tenant, connection, and provider message id. Send attempts are unique per tenant and idempotency key, and `sent` defaults to false. System role grants add `mailbox.read`, `mailbox.connect`, `mailbox.draft`, `mailbox.review`, and `mailbox.send` for owners and administrators, with narrower grants for sales and viewer roles.

## 15. Outbound send controls (Sprint 7)

Migration `20261105220000_email_send` is forward-only. It adds `mailbox_connections.send_capability` with default `READ_ONLY`, and `acceptance_state`, `correlation_id`, and `http_status` on `mailbox_send_attempts`. It adds `email_send_policies` and `email_send_quotas`. Both new tables have forced row-level security, `tenant_isolation`, and grants to `salesos_app` and `salesos_worker` only.

`email_send_policies.enabled` and `kill_switch` default to false. `email_send_quotas` counts provider-accepted attempts per tenant, connection, and UTC day. A policy row is not created by the migration, so a missing policy means tenant sending is off. `sending_enabled` stays false. No row is set to `SEND_AUTHORIZED` by the migration.

Migration `20261105233000_send_quota_fence` is forward-only. It adds `user_hourly_cap` (default 10), `tenant_daily_cap` (default 100), and `policy_revision` on `email_send_policies`. It adds `revocation_version`, `policy_revision`, `payload_digest`, and `accepted_at` on `mailbox_send_attempts`, and `cc` and `bcc` on `mailbox_draft_versions`. It creates `email_send_reservations` with forced row-level security, `tenant_isolation`, uniqueness on `(tenant_id, draft_version_id)` and `(tenant_id, attempt_id)`, and grants to `salesos_app` and `salesos_worker` only. Reservation states are `RESERVED`, `ACCEPTED`, `RELEASED`, and `UNCERTAIN`. Holding states consume the UTC hourly, daily, tenant-daily, and user-hourly caps. `RELEASED` does not.

## 16. Communication operations (Sprint 8)

Migration `20261106013000_mailbox_operations` is forward-only. It adds `mailbox_connections.health_state` (default `NOT_CONFIGURED`) and `sync_paused` (default false). It adds `mailbox_health_events`, `mailbox_sync_runs`, `mailbox_provider_errors`, `mailbox_operational_alerts`, and `mailbox_provider_verifications`. Each new table has forced row-level security, `tenant_isolation`, a foreign key to `tenants` and to `mailbox_connections`, and grants to `salesos_app` and `salesos_worker` only. Alert identity is unique per tenant and dedupe key. Sync runs store a cursor fingerprint, not the provider cursor. Verification `origin` is written by the server.

The same migration replaces `list_due_mailbox_connections` so a paused connection is skipped and `SYNC_PARTIAL` remains due. It inserts `mailbox.operations.read`, `mailbox.operations.manage`, `mailbox.sync.trigger`, `mailbox.sync.recover`, and `mailbox.health.read` for existing owner and administrator roles, with narrower grants for manager and reviewer roles. It does not enable sending.

Send attempts remain the durable intent and attempt record. The idempotency key is the draft version plus the state recorded before the provider call (`IN_FLIGHT`). A later provider result updates that same row. `sent` stays false. Provider acceptance is stored as `PROVIDER_ACCEPTED` with reconciliation `PROVIDER_ACCEPTED_NOT_DELIVERED`. An interrupted call is stored as `DELIVERY_UNKNOWN` and is not eligible for another automatic dispatch.

## 17. Campaign tables (Sprint 9)

Migration `20261108120000_campaigns` is forward-only. It adds `audience_segments`, `audience_segment_versions`, `audience_members`, `campaigns`, `campaign_products`, `campaign_audiences`, `campaign_exclusions`, `campaign_sequences`, `campaign_sequence_versions`, `campaign_sequence_steps`, `campaign_sequence_conditions`, `campaign_templates`, `campaign_template_versions`, `campaign_enrollments`, `campaign_step_executions`, `campaign_drafts`, `campaign_draft_versions`, `campaign_approvals`, `campaign_schedules`, `campaign_runs`, `campaign_policy_evaluations`, `campaign_activity`, and `campaign_analytics_snapshots`. Each has forced row-level security, `tenant_isolation`, and grants to `salesos_app` and `salesos_worker` only. These names are in `TENANT_TABLES`.

`campaigns.sending_status` must equal `NOT_AUTHORIZED`. `campaigns.live_delivery` must equal false. Enrollment identity is unique per tenant, campaign, channel, and verified identity key. One pending approval is unique per tenant, kind, subject, and version. A snapshot segment version is frozen after materialization. Existing enrollments keep the sequence version they were given.

Migration `20261108120000_campaigns` also inserts the Sprint 9 campaign permissions for existing roles. Owners and administrators receive the campaign permissions. Managers do not receive `campaigns.review`. Sales roles receive `campaigns.read`. Analysts and viewers also receive `campaigns.analytics.read`. Reviewers receive read, review, and analytics.

Migration `20261108130000_campaign_schedule_drain` adds `list_due_campaign_schedules()`. It is `SECURITY DEFINER`, owned by `salesos_directory`, uses `search_path = pg_catalog`, and is executable by `salesos_worker` only. It returns a simulating campaign whose wait is due. It does not return a campaign that is authorized to send, because none can be.

## 18. WhatsApp tables (Sprint 10)

Migrations `20261108140000_whatsapp` and `20261108141000_whatsapp_resolve_grant` are forward-only. They add `whatsapp_connections`, `whatsapp_phone_numbers`, `whatsapp_credentials`, `whatsapp_conversations`, `whatsapp_messages`, `whatsapp_message_statuses`, `whatsapp_contact_links`, `whatsapp_consents`, `whatsapp_templates`, `whatsapp_template_versions`, `whatsapp_drafts`, `whatsapp_draft_versions`, `whatsapp_approvals`, `whatsapp_assignments`, `whatsapp_alerts`, `whatsapp_provider_errors`, `whatsapp_verifications`, and `whatsapp_webhook_receipts`. Each has forced row-level security, `tenant_isolation`, and grants to `salesos_app` and `salesos_worker` only. These names are in `TENANT_TABLES`.

`whatsapp_connections.outbound_enabled` and `whatsapp_phone_numbers.outbound_enabled` must stay false. Message direction must stay `INBOUND`. Message and status origin must stay `STUB_TESTED` or `LOCAL_CAPTURE`. Template provider status cannot be `PROVIDER_APPROVED` in this migration. Provider phone ids are unique across tenants. Drafts are unique per source message when a source exists.

`whatsapp_ingress` has no `tenant_id`. It stores the event key, provider phone id, kind, and status. It does not store message text. `resolve_whatsapp_phone(text)` is security-definer, owned by `salesos_directory`, and executable by `salesos_app` and `salesos_worker`. The directory role can select connections and phone numbers so the function can see a mapped number without a caller-supplied tenant. Unmapped numbers stay quarantined.

Migration `20261108142000_whatsapp_ingress_guard` removes direct table access for `salesos_app` and `salesos_worker`. Those roles look up, insert, and update one ingress row through `whatsapp_ingress_by_key`, `whatsapp_ingress_by_id`, `whatsapp_ingress_insert`, and `whatsapp_ingress_set_status`. Each function is security-definer, owned by `salesos_directory`, uses `search_path = pg_catalog`, and is not executable by public. The directory role already had `BYPASSRLS` before this sprint. This migration does not grant that attribute again.

## 19. Calendar tables (Sprint 11)

Migration `20261108150000_calendar` is forward-only. It adds `calendar_connections`, `calendar_calendars`, `calendar_credentials`, `calendar_oauth_states`, `calendar_rules`, `calendar_blocked_dates`, `calendar_meeting_types`, `calendar_meeting_type_hosts`, `calendar_holds`, `calendar_meetings`, `calendar_approvals`, `calendar_notes`, `calendar_outcomes`, `calendar_tasks`, `calendar_activity`, `calendar_alerts`, `calendar_provider_errors`, `calendar_verifications`, and `calendar_external_links`. Each has forced row-level security, `tenant_isolation`, and grants to `salesos_app` and `salesos_worker` only. These names are in `TENANT_TABLES`.

`calendar_connections.write_enabled` must stay false. Meeting state cannot be `EXTERNALLY_CONFIRMED` or `EXTERNAL_SYNC_PENDING`. External-link state can only be `NOT_ATTEMPTED` or `CLOSED_GATE`, and `provider_event_id` must stay null. Verification origin can only be `STUB_TESTED` or `LOCAL_CAPTURE`. OAuth state hashes are single-use. The migration also inserts the Sprint 11 calendar permissions for existing roles. Managers do not receive `calendar.notes.manage`. Viewers receive read, analytics, and operations only.

## 20. Agent workflow tables (Sprint 12)

Migration `20261130180000_agent_workflows` is forward-only. It adds `agent_workflow_definitions`, `agent_workflow_versions`, `agent_workflow_runs`, `agent_workflow_steps`, `agent_context_artifacts`, `agent_handoff_requests`, `agent_approval_bindings`, `agent_execution_policies`, `agent_usage_reservations`, `agent_execution_events`, and `agent_incidents`. Each has forced row-level security, `tenant_isolation`, and grants to `salesos_app` and `salesos_worker` only. These names are in `TENANT_TABLES`.

A published version is immutable. A run stores `version_id` and does not follow a later version. Step attempts and the lease live on `agent_workflow_steps`. Budget consumption lives on `agent_workflow_runs.consumed_steps`. `agent_execution_policies.external_send_enabled` must stay false. Artifacts are unique per tenant, run, and step. Approval bindings are unique per tenant, digest, and decision. Existing `audit_events`, `agent_runs`, `llm_usage`, and `outbox_events` are reused. The migration also inserts the Sprint 12 agent permissions for existing Owner, Admin, and Reviewer roles.

`20261130193000_agent_workflow_builder` adds `agent_workflow_definitions.revision` and `max_steps`, `agent_workflow_steps.lease_until` and `lease_owner`, artifact `provenance`, `domain_type`, `domain_id`, `validation_status`, and `access_class`, and `agent_approval_bindings.expires_at`. `20261130200000_agent_approval_revocation` adds `REVOKED` to the approval decision check. Both are forward-only.

## 21. Analytics tables (Sprint 13)

Migration `20261130220000_analytics` is forward-only. `analytics_metric_definitions` is platform-wide and has no `tenant_id`. The tenant tables are `analytics_aggregation_runs`, `analytics_aggregation_checkpoints`, `analytics_daily_snapshots`, `analytics_saved_reports`, `analytics_report_versions`, `analytics_report_runs`, `analytics_report_schedules`, `analytics_export_jobs`, `analytics_export_artifacts`, `analytics_data_quality_results`, `analytics_source_freshness`, `analytics_operational_incidents`, `sales_opportunities`, `sales_opportunity_stage_events`, `sales_opportunity_amount_history`, and `sales_attribution_links`. Each tenant table has forced row-level security, `tenant_isolation`, and grants to `salesos_app` and `salesos_worker` only. Those names are in `TENANT_TABLES`.

Snapshots are unique on tenant, bucket start, and definition version. Export jobs are unique on tenant and idempotency key. Opportunity amounts are integers in minor units with a three-letter currency. The migration backfills the analytics permissions onto existing Owner and Admin roles. It does not change an earlier migration.

## 22. Enterprise tables (Sprint 14)

`20261209150000_enterprise_readiness` adds the plan catalog, tenant security policy, OIDC providers and account links, subscriptions, usage meters, billing accounts, invoices, payment events, integration configuration, feature flags, preferences, and incidents. Those tenant tables use forced row-level security. `oidc_transactions` is keyed by `organization_id` so it is not a `tenant_id` table. `20261209153000_enterprise_identity_grants` lets the identity role maintain MFA factors and recovery codes, and adds `tenant_login_policy` for the SSO-only gate. Neither migration edits an earlier file. `salesos_directory` remains the security-definer owner and was not given new bypass rights.
