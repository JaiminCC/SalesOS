# Product screen inventory

A screen here is either a workspace page id or a named section constant inside a desk. Parent routes are not counted again when their sections are listed. Status `FUNCTIONAL` means a Playwright test asserts a server result for that surface. `PARTIALLY_FUNCTIONAL` means the component calls the API and this phase did not assert every action. `INTENTIONALLY_DISABLED` and `REQUIRES_LIVE_PROVIDER` are truthful blocked states.

## CRM — 8 screens

`LeadsDesk` `SECTIONS`. Route `/workspace/leads`. Qualification (`/workspace/qualification`) opens the same desk on `leads` when signed in.

| Screen | Component | API | Status |
| --- | --- | --- | --- |
| Companies | `LeadsDesk` | `accounts/*` | FUNCTIONAL |
| Contacts | `LeadsDesk` | `contacts/*`, `contacts/consent` | FUNCTIONAL. Unknown stays distinct until `Record fictional consent evidence`. `connected-journey.spec.ts`. |
| Leads | `LeadsDesk` | `leads/*`, `qualification/run`, `qualification/override`, `eligibility/evaluate` | FUNCTIONAL |
| Import | `LeadsDesk` | `lead-imports/*` | FUNCTIONAL |
| Discovery | `LeadsDesk` | `discovery/*` | FUNCTIONAL |
| Suppression | `LeadsDesk` | `suppression/*` | FUNCTIONAL for account-scoped create, detail, eligibility, removal, and viewer denial. `crm-surfaces.spec.ts`. |
| Duplicates | `LeadsDesk` | `duplicates/*` | FUNCTIONAL for import detection and the supported merge. Dismissal is not available. `crm-surfaces.spec.ts`. |
| Contact windows | `LeadsDesk` | `contact-policies/*` | FUNCTIONAL for save, reload, invalid range, and invalid time zone. Overnight windows are rejected. `crm-surfaces.spec.ts`. |

Permissions are the CRM permissions on each section constant. Tenant scope is the session organization. Database ids stay in navigation tokens.

## Campaigns — 6 screens

`CampaignsDesk` `SECTIONS`. Route `/workspace/campaigns`. Live sending is `INTENTIONALLY_DISABLED`.

| Screen | Status |
| --- | --- |
| campaigns | FUNCTIONAL for create, audience, sequence, and simulation |
| segments | FUNCTIONAL for preview, save, and snapshot materialize. `campaign-surfaces.spec.ts` and `connected-journey.spec.ts`. Clone and archive are not on the screen. |
| sequences | FUNCTIONAL for create and publish in `connected-journey.spec.ts`, and for preparation in `campaign.spec.ts`. |
| templates | FUNCTIONAL for create, unknown-variable rejection, and immutable view. Not a Meta template. No in-place edit. `campaign-surfaces.spec.ts`. |
| monitor | FUNCTIONAL for simulation status in `campaign.spec.ts`. Not repeated in Phase 2.1. |
| analytics | FUNCTIONAL for stored counts and `NOT AVAILABLE` external rates. `campaign-surfaces.spec.ts`. |

## Communications — 15 screens

Inbox `SECTIONS` (9): connections, threads, drafts, approvals, delivery, sending, operations, syncs, alerts. Route `/workspace/inbox`.

WhatsApp `SECTIONS` (6): overview, connections, phones, conversations, templates, alerts. Route `/workspace/whatsapp`.

Capture and signed fixtures are FUNCTIONAL in `mailbox.spec.ts` and `whatsapp.spec.ts`. Provider send and Meta verification are `REQUIRES_LIVE_PROVIDER` and stay not authorized.

## Meetings — 12 screens

`CalendarDesk` `SECTIONS`: overview, meetings, requests, availability, types, connections, policies, proposals, notes, tasks, operations, audit. Route `/workspace/meetings`.

Internal booking is FUNCTIONAL in `calendar.spec.ts`. External calendar write and Meet or Teams URLs are `INTENTIONALLY_DISABLED`.

## Analytics — 20 screens

`AnalyticsDesk` `SECTIONS`: overview, executive, funnel, leads, campaigns, email, whatsapp, meetings, agents, usage, revenue, forecast, attribution, reports, builder, history, exports, schedules, quality, operations. Route `/workspace/analytics`.

The analytics spec asserts stored records and does not invent revenue. Individual sections beyond the exercised overview, report, and export path are PARTIALLY_FUNCTIONAL.

## AI agents — 15 screens

Routes: `command`, `agents`, `control`, `inspector`, `workflow`, `approvals`, `models`, and the 8 `AGENT_SCREENS` (`LEAD_DISCOVERY`, `LEAD_QUALIFICATION`, `CAMPAIGN_STRATEGY`, `EMAIL_CONVERSATION`, `WHATSAPP_CONVERSATION`, `MEETING_SCHEDULING`, `PRODUCT_KNOWLEDGE`, `COMPLIANCE_POLICY`).

`agents.spec.ts` and `workflows.spec.ts` cover the control center, builder, inspector, and domain artifact links. `agent-fixtures.spec.ts` opens each of the eight specialist screens, asserts `BLOCKED_BY_POLICY`, and runs one labeled fixture. That fixture is the workflow engine, not a model call. Real-model acceptance remains `REAL_MODEL_NOT_EXECUTED`.

## Enterprise and product — 30 surfaces

Security Center pills (9): overview, sessions, events, mfa, billing, usage, operations, platform, incidents.

Other page ids: preferences, sso, users, integrations, webhooks, audit, settings, organizations, sessions, invitations, defaults, icps, knowledge.

Product tabs (8): Details, Versions, Positioning, ICP, Pricing, Objections, Knowledge, Preview.

Auth views (6) are public: login, register, forgot, reset, mfa, sso.

MFA, local OIDC, billing sandbox, preferences, users, and products are FUNCTIONAL in the existing specs. Live Entra, Google, SAML, and payment collection are `REQUIRES_LIVE_PROVIDER` or not implemented. SAML is not implemented.

## Signed-out demonstration

Command, agents, leads, campaigns, inbox, analytics, approvals, and qualification still render `data.js` only when `signedIn` is false, and the footer says the records are fictional.
