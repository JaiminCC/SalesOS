# Product business acceptance

Journeys below are the Playwright scenarios on the final uncommitted tree. `pnpm test:e2e` exited 0 with 19 passed. A journey is not marked passed from a render alone. Module acceptance stays PARTIAL where a desk still has sections this phase did not assert action by action.

| Journey | Evidence | Result |
| --- | --- | --- |
| Onboarding | `auth-flow.spec.ts` registers, verifies, resets a password, creates a second organization, invites a member, and switches workspace | PASS, 12.8s |
| Product and knowledge | `products.spec.ts` creates, publishes, and isolates a product | PASS, 4.7s |
| CRM | `crm.spec.ts` creates a company, contact, and lead, runs qualification, records a human score override, checks eligibility, imports, and archives | PASS, 8.8s |
| Campaign | `campaign.spec.ts` prepares a campaign and does not send | PASS, 7.1s |
| Email | `mailbox.spec.ts` uses capture mail and does not claim a live send | PASS, 2.6s and 13.7s |
| WhatsApp | `whatsapp.spec.ts` records a fixture and does not send | PASS, 4.8s |
| Meetings | `calendar.spec.ts` keeps bookings internal and lets a second reviewer approve one | PASS, 4.8s and 9.2s |
| Agent workflow | `agents.spec.ts` and `workflows.spec.ts` | PASS, 4 tests |
| Analytics and reporting | `analytics.spec.ts` uses stored records and does not invent revenue | PASS, 8.1s |
| Enterprise security | `enterprise.spec.ts` and `enterprise-auth.spec.ts` cover the security center, MFA, local OIDC, and tenant isolation | PASS |
| Billing | Sandbox path in `enterprise.spec.ts`. Billing code was not changed. The Sprint 14.1 container run was not repeated. | PASS for the browser sandbox path |
| Platform administration | `enterprise.spec.ts` denies platform access to an ordinary owner | PASS for that denial |
| Settings persistence | Organization create and switch in `auth-flow.spec.ts` and `management.spec.ts`. Signed-in settings no longer write the demonstration policy. | PASS |

The single fictional organization script that chains all 34 steps was not added. The same behaviors are split across the specs above. External sends, calendar writes, and payment collection were not enabled.
