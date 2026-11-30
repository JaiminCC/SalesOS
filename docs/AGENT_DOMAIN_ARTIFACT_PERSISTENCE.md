# Domain artifact persistence

`performWorkflowStep` writes the domain row and the orchestration artifact in the same database transaction. The idempotency key is `workflow:{runId}:{stepKey}` except meetings, which use the step id as `source_id`. A replay finds the existing row and does not insert another.

| Tool | Domain row | Also an orchestration artifact | When it does not write |
|---|---|---|---|
| `crm.lead.search` | `crm_activities` note and `crm_evidence` | `RESEARCH_NOTE` | No stored lead |
| `crm.lead.qualify` | `crm_qualifications` | `QUALIFICATION` | No stored lead |
| `campaign.prepare` | `campaigns` draft, `sending_status=NOT_AUTHORIZED`, `live_delivery=false` | `CAMPAIGN_PROPOSAL` | Every stored lead is suppressed. No campaign row is created |
| `email.draft.propose` | `mailbox_drafts` plus one version | `CONVERSATION_DRAFT` | No mailbox connection or no stored message |
| `whatsapp.draft.propose` | `whatsapp_drafts` status `AWAITING_REVIEW` plus one version | `CONVERSATION_DRAFT`. The inspector domain link is the conversation id | No stored WhatsApp message |
| `calendar.slot.propose` | `calendar_meetings` state `DRAFT`, `LOCAL_ONLY`, `AI_PROPOSAL` | `MEETING_PROPOSAL` | Evidence is a fixture, stub, or missing, or no meeting type and organizer rule |
| `product.knowledge.read` | No new product row. The artifact cites published chunks | `KNOWLEDGE_FACTS` | Missing product completes with `published: false` |
| `compliance.review` | `crm_evidence` advisory counts | `COMPLIANCE_REVIEW` | Always writes the advisory row |

The inspector button opens a navigation token for a campaign, mailbox draft, WhatsApp conversation, or calendar meeting. CRM evidence and qualifications stay on the lead and have no separate navigation type.

`workflow-domain.spec.ts` created one research note, one qualification, one non-sending campaign, one mailbox draft, one WhatsApp draft, and no meeting while the mailbox text was `LOCAL TEST DATA`. After that message was changed to `LOCAL_CAPTURE`, one internal meeting proposal was created. Provenance stayed `LOCAL_CAPTURE`, not `AUTHENTIC_PROVIDER_EVENT`. Send attempts and external calendar links stayed zero. Playwright did not open those domain screens.
