# Analytics source inventory

No opportunity or invoice model existed before Sprint 13. `sales_opportunities` is new and is filled only by an authorized user.

| Metric family | Table | Meaning | History | Limitation |
|---|---|---|---|---|
| Active, qualified, review, new leads | `crm_leads` | Current stage, plus `created_at` for new leads | `crm_stage_history` stores transitions that were written | A current stage is not a past conversion |
| Qualification grade | `crm_leads.grade` and `crm_qualifications` | The grade stored on the lead | Qualification rows keep `scoring_version` | Versions are not compared as one score |
| Campaigns | `campaigns`, `campaign_drafts` | Preparation state | State is current | `sending_status` stays `NOT_AUTHORIZED` |
| Email | `mailbox_messages`, `mailbox_drafts`, `mailbox_send_attempts` | Provenance and acceptance state | Message timestamps | Capture and fixtures are not provider mail |
| WhatsApp | `whatsapp_messages`, `whatsapp_drafts` | Origin and drafts | Provider timestamp | Fixtures are not customer replies |
| Meetings | `calendar_meetings`, `calendar_outcomes`, `calendar_external_links` | Internal rows and outcomes | Outcome rows | A null `provider_event_id` is not a confirmation |
| Agents | `agent_workflow_runs`, `agent_handoff_requests` | Run state and open handoffs | Run rows | Waiting is not success or failure |
| Usage | `llm_usage` | Tokens and stored `cost_minor` | Created time, `retry_count` | Local Ollama has no invented price |
| Revenue | `sales_opportunities` | User-entered amount and stage | Stage and amount history tables | Won is not recognized revenue |
| Quality | `crm_leads` | `CONSENT_UNKNOWN` and `UNRATED` | Current row | Missing data is not fabricated |

Tenant scope is the session tenant. Forced RLS applies to every tenant-owned table. Message bodies are not selected by these queries.
