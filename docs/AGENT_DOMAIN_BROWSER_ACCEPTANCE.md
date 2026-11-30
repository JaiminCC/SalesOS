# Domain browser acceptance

Playwright test: `workflow domain records open from the inspector`. This is browser verification. The database test `workflow-domain.spec.ts` remains the transaction proof.

Preconditions are labeled `LOCAL_CAPTURE` rows: one CRM lead, one stored mailbox message, one stored WhatsApp message, one calendar rule, and one meeting type. They are not provider events and they are not workflow results.

Each result is created by publishing a one-step workflow and starting it with evidence mode `AUTHENTIC`. The server classifies the stored source. The inspector shows the provenance, then Open domain record navigates with a session token.

| Record | Screen | Browser-visible status |
|---|---|---|
| Campaign | `/workspace/campaigns/view` | `DRAFT`, `NOT_AUTHORIZED`, live delivery false. The page says this preparation is not delivery. |
| Mailbox draft | `/workspace/inbox/view` | `Status DRAFT`. Body says it was not sent. Send stays disabled. |
| WhatsApp draft | `/workspace/whatsapp/view` | `AWAITING_REVIEW` on the seeded conversation. Provenance on the inspector is `LOCAL_CAPTURE`. Live send is not authorized. |
| Meeting | `/workspace/meetings/view` | `DRAFT`, `LOCAL_ONLY`, `AI_PROPOSAL`. Provider event none. Conference URL none. |

The campaign view survives reload. A second tab in the same browser context opens it from the copied navigation token. The URL does not contain a database id.

Organization B does not see the campaign name, draft text, conversation, or meeting title. Direct gets for those ids return 404. A member with `agents.read` and `agents.traces.read` can inspect the run. The inspect payload does not include the draft body, and `drafts/get` returns 403. After the owner membership is suspended, workflow overview returns 403.

The owner cannot approve their own step. The campaign remains `NOT_AUTHORIZED`. Approval does not send.

`REAL_PROVIDER_VERIFIED` is not displayed. `MODEL_ACCEPTED` is not used as provider proof on these screens.
