# Agent directory

| Type | Purpose | Tool | Permission checked by the tool catalog |
|---|---|---|---|
| `LEAD_DISCOVERY` | Search authorized CRM records and record missing facts. | `crm.lead.search` | `crm.leads.read` |
| `LEAD_QUALIFICATION` | Explain ICP fit from stored facts. | `crm.lead.qualify` | `crm.leads.read` |
| `CAMPAIGN_STRATEGY` | Prepare an internal campaign proposal. | `campaign.prepare` | `campaigns.read` |
| `EMAIL_CONVERSATION` | Draft from captured mailbox context only. | `email.draft.propose` | `mailbox.read` |
| `WHATSAPP_CONVERSATION` | Draft from stored WhatsApp conversations only. | `whatsapp.draft.propose` | `whatsapp.conversations.read` |
| `MEETING_SCHEDULING` | Propose internal slots from local rules. | `calendar.slot.propose` | `calendar.availability.read` |
| `PRODUCT_KNOWLEDGE` | Return published product facts and citations. | `product.knowledge.read` | `products.read` |
| `COMPLIANCE_POLICY` | Explain consent, suppression, and approval limits. | `compliance.review` | `crm.suppression.read` |

Each entry has versioned behavior in code, a 10 or 15 second intended timeout, a retry count of 0 or 1, and no external send. The directory screen reads this catalog from `POST /api/v1/management/workflows/directory`. Enabling an agent in policy cannot add a blocked tool.

The names are not authority. The server executes the tool id on the stored node. A model cannot rename an agent into a send permission.
