# Agent tool governance

Workflow tools are a separate allowlist from the supervisor registry. The model may only select these ids:

| Tool | Side effect |
|---|---|
| `product.knowledge.read` | `PURE_READ` |
| `crm.lead.search` | `PURE_READ` of lead ids and states, plus one internal CRM note when a lead exists |
| `crm.lead.qualify` | `INTERNAL_PROPOSAL` from stored score and grade |
| `compliance.review` | `PURE_READ` |
| `campaign.prepare` | `INTERNAL_PROPOSAL` |
| `email.draft.propose` | `INTERNAL_PROPOSAL` |
| `whatsapp.draft.propose` | `INTERNAL_PROPOSAL` |
| `calendar.slot.propose` | `INTERNAL_PROPOSAL` of local slots |

Blocked ids: `http.request`, `shell.exec`, `sql.execute`, `mailbox.send`, `whatsapp.send`, `campaign.send`, `calendar.event.create`, `calendar.invitation.send`.

There is no generic HTTP tool. The workflow files do not call `sendDraft`, `sendWithGmail`, `sendWithGraph`, `createExternalEvent`, or `fetch`. Meeting proposals call `suggestSlots` and do not create a calendar meeting or an external link inside the workflow transaction.
