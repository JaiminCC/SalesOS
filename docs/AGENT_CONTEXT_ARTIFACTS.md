# Agent context artifacts

Each artifact stores tenant, run, step key, producer agent, artifact type, schema version, body, origin, and SHA-256 content hash. The unique key is tenant + run + step.

| Producer | Type | Origin |
|---|---|---|
| Product knowledge | `KNOWLEDGE_FACTS` | `REAL_INTERNAL_EXECUTION`. Missing product completes with `published: false` and an empty citation list. |
| Lead discovery | `RESEARCH_NOTE` | Lead id, stage, eligibility, and suppression only. Free text from the account is not copied. |
| Qualification | `QUALIFICATION` | `DETERMINISTIC_STORED_FACTS`. |
| Compliance | `COMPLIANCE_REVIEW` | Advisory counts. |
| Campaign | `CAMPAIGN_PROPOSAL` | Eligible and excluded counts. No send. |
| Email or WhatsApp | `CONVERSATION_DRAFT` | `EXTERNAL_NOT_AUTHORIZED` when no stored message exists. `STUB_TEST` for a labeled fixture. |
| Meeting | `MEETING_PROPOSAL` | Local slots, `externalEvent: NOT_AUTHORIZED`, `booked: false`. |

The inspector projects type, origin, and hash. It does not return the body.
