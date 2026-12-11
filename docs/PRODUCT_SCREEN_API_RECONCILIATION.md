# Product screen and API reconciliation

Signed-in data paths use `managementRequest`, `authRequest`, or `listProducts` in `apps/web/lib/auth-client.ts`. They post to `/api/v1/management/...` or the identity routes. The session organization is the tenant scope. Navigation tokens hide database ids.

| Screen | Action | Result after this audit |
| --- | --- | --- |
| Qualification, signed in | Open the menu | `LeadsDesk` loads `leads/list`. No `data.js` rows. |
| Qualification, signed in | Run qualification | `POST qualification/run`, then `leads/get`. Covered by `crm.spec.ts`. |
| Lead detail, signed in | Record human override | `POST qualification/override`, then `leads/get`. Covered by `crm.spec.ts`. |
| Qualification, signed out | Mark qualified | Still writes the demonstration store and says so. |
| Settings, signed in | Switch or create an organization | `switchOrganization` and `createOrganization`. Covered by `auth-flow.spec.ts`. |
| Settings, signed in | Model or policy toggle | Removed. Models and preferences are separate persisted screens. |
| Settings, signed out | Local toggles | Still local, and the copy says the demonstration is local. |
| Sidebar badges, signed in | Approval and inbox counts | Demonstration counts are not shown. |
| Meetings, WhatsApp, products, users, audit, signed out | Open the menu | Sign-in panel. No API call and no demonstration records. |
| Command, leads, campaigns, inbox, analytics, agents, approvals, signed out | Open the menu | Labeled demonstration data remains. |
| Command, leads, campaigns, inbox, analytics, agents, approvals, meetings, WhatsApp, signed in | Open the menu | The matching desk calls the API. |

No signed-in desk imports `data.js`. The only import is `SalesOS.jsx`, and those seeds render when `signedIn` is false.
