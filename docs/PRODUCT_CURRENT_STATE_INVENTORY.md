# Product current-state inventory

Counted from source on 9 December 2026.

| Source | Count |
| --- | --- |
| App routes | 2: `/` and `/workspace/[[...slug]]` |
| Sidebar destinations | 21, from the `menu` array in `apps/web/components/SalesOS.jsx` |
| Specialist agent routes | 8, from `AGENT_SCREENS` |
| Extra workspace page ids | 8: `organizations`, `sessions`, `invitations`, `defaults`, `icps`, `knowledge`, `models`, `workflow` |
| Auth views | 6: `login`, `register`, `forgot`, `reset`, `mfa`, `sso` |
| Nest controller methods | 417, from `@(Get|Post|Patch|Put|Delete)` in `apps/api/src/**/*.controller.ts` |
| Playwright specs | 13 files, 19 tests before this audit; the CRM spec gained assertions and still counts as 1 test |

Workspace page ids are 21 + 8 + 8 = 37. With the 6 auth views, the route-level inventory is 43.

Signed-in desks load PostgreSQL through `managementRequest`. Signed-out Command Center, leads, campaigns, inbox, analytics, approvals, agents, and qualification keep labeled demonstration data in `localStorage` key `salesos-prototype-v2`. Meetings, products, users, WhatsApp, audit, and the other live desks now ask a signed-out visitor to sign in instead of calling the API.

External send, external calendar write, and payment collection remain closed.
