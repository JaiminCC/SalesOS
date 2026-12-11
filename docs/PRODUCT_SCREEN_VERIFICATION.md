# Screen verification

Source inventory and browser verification are separate. `docs/PRODUCT_SCREEN_INVENTORY.md` lists 106 named surfaces. A row in that inventory is not evidence that the surface was exercised.

Browser assertions added in Phase 2.1:

| Surface | Assertion | Test |
| --- | --- | --- |
| Suppression | Account suppression persists, blocks eligibility, and removal changes the next eligibility result. A viewer receives 403 on create. | `crm-surfaces.spec.ts` |
| Duplicates | Importing the same legal name and country opens a candidate. Merge keeps a company and states that contacts are not rewritten. | `crm-surfaces.spec.ts` |
| Contact windows | Saved minutes survive reload. An equal start and end is rejected. `Not/A/Zone` is rejected. | `crm-surfaces.spec.ts` |
| Campaign templates | A valid template reloads with version 1 and no Edit control. `{{secret_field}}` is rejected. | `campaign-surfaces.spec.ts` |
| Campaign segments | Preview reports matching and eligible counts, then the segment reloads. | `campaign-surfaces.spec.ts` |
| Campaign analytics | Sent, delivered, and conversions stay `NOT AVAILABLE`. | `campaign-surfaces.spec.ts` |
| Eight specialist agents | Each screen loads, stays `BLOCKED_BY_POLICY`, and records a labeled fixture state. | `agent-fixtures.spec.ts` |
| Connected organization | Product, CRM, campaign, report, export, fixture, and reviewer share one organization. | `connected-journey.spec.ts` |
| Representative layouts | Six viewports on six routes keep the primary action available and do not overflow the document. | `responsive.spec.ts` |

Screenshots for these runs are in `docs/verification/product-phase-2-1/`. They use fictional organizations. They do not include passwords, tokens, or mailbox bodies.

Communications, meetings, and enterprise sections that were already covered by the Phase 2 suite were not all repeated here. Sections that neither suite asserts remain `NOT_EXECUTED`.
