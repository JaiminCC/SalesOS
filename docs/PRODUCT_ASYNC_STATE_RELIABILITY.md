# Asynchronous state reliability

Signed-in desks still use component state and `sessionStorage` navigation tokens. No new state library was added.

| Desk | Protection |
| --- | --- |
| Product catalog | Detail generation. Actions and save wait until the loaded product id is the selected row. A late `GET /api/v1/products/:id` cannot replace the newer selection. |
| Product editor (`LiveDesk`) | The record and form clear when a load starts. A response is applied only when its id matches the navigation resource and the request is still the latest one. A new token for the same mode reloads the editor. Save is disabled until that record exists. |
| Companies, contacts, leads | The list still clears on section change. Detail clears when a load starts. A mismatched id is ignored. Edit forms render only after the record loads, so save cannot post the previous id or create a duplicate by mistake. |
| Campaigns, segments, sequences, templates | Detail clears on load. A mismatched id is ignored. Follow-up reads use the id from the action and the section that is open. |
| Mailbox drafts | Detail clears on load. Submit and the edit form wait for the loaded draft. Submit reloads that same draft id. |

Tenant changes still go through the server session. These checks do not replace server authorization, revision checks, or RLS.

Destructive actions on a detail page are not shown while that detail is absent. The catalog editor buttons are disabled rather than bound to the previous product.
