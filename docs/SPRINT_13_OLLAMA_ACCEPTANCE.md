# Sprint 13 Ollama acceptance

Ran on 30 November 2026 against local `gemma4:e4b` at `http://127.0.0.1:11434`. The model is not a production default.

The prompt contained only these stored facts:

- `crm.active_leads` value `0`, status `ACTUAL`
- `revenue.recognized` status `UNAVAILABLE`
- `campaign.delivery` status `UNAVAILABLE`
- `email.sent` status `UNAVAILABLE`

The first accepted reply was: "The current CRM status shows zero active leads. Data for key performance indicators are currently unavailable. Specifically, there is no recognized revenue data, nor is there available information regarding campaign delivery or the number of emails sent." Duration was 3822 ms.

Sprint 13.1 ran the same script again. The model replied: "The CRM records indicate that there are zero active leads. Key operational and financial data is currently unavailable within the system. Specifically, information regarding recognized revenue, campaign delivery status, and the total number of emails sent cannot be accessed." Duration was 16998 ms.

Validation accepted both texts. Neither introduced a dollar amount, a sent count, or a conversion. Neither run updated a metric snapshot. `llm_usage` stored provider `ollama`, model `gemma4:e4b`, `usage_source` `local`, and `cost_minor` 0. That stored zero is a local unmetered call, not a measured infrastructure cost. The agent run report records provenance `MODEL_GENERATED` and validation `ACCEPTED`. The script exited 0 both times.

Agent history cannot be hard-deleted, so the local acceptance tenant remains. It is not a customer tenant and it did not send email, WhatsApp, or a calendar write.
