# Cross-module workflows

Lead research reads `crm_leads` and, when a lead exists, writes one `crm_activities` note and one `crm_evidence` row keyed by `workflow:{runId}:{stepKey}`. Qualification writes one `crm_qualifications` row for the stored score and grade. It does not call `qualifyCrmLead`, because that function takes its own lease.

Campaign preparation writes a `campaigns` row in `DRAFT` with `sending_status` `NOT_AUTHORIZED` and `live_delivery` false, unless every stored lead is suppressed. It does not create a send, a sequence delivery, or an audience mutation.

Email and WhatsApp steps write a non-sending draft only when a stored message exists. A labeled fixture or `LOCAL TEST DATA` keeps the draft text as a fixture and provenance `STUB_TEST`. Zero stored messages wait with `WAITING_EXTERNAL_EVIDENCE`. Neither step calls a send adapter. The WhatsApp inspector link opens the conversation that holds the draft.

Meeting preparation writes a `calendar_meetings` row in `DRAFT`, `LOCAL_ONLY`, and `AI_PROPOSAL` only when stored evidence is `LOCAL_CAPTURE` or `AUTHENTIC_PROVIDER_EVENT` and a meeting type plus the actor's calendar rule exist. A fixture or stub does not create that row. It does not insert `calendar_external_links`.

Knowledge reads a published `product_versions` row and up to three approved chunk excerpts. Missing knowledge completes with `published: false` so the rest of the graph can run. Citations are the stored excerpts, truncated to 240 characters.

The composite `QUALIFIED_LEAD_TO_MEETING_PREPARATION` follows knowledge, discovery, qualification, compliance, campaign approval, email, and meeting. Without a stored inbound message it stops at the email step with `WAITING_EXTERNAL_EVIDENCE`. It does not synthesize a prospect reply.
