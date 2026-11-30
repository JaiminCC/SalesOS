# Specialist agent screens

One component, `AgentWorkspace`, serves eight routes. The directory button `Open {TYPE}` navigates there. The page id is the route. No database id is in the URL.

| Route | Agent |
|---|---|
| `/workspace/agent-discovery` | `LEAD_DISCOVERY` |
| `/workspace/agent-qualification` | `LEAD_QUALIFICATION` |
| `/workspace/agent-campaign` | `CAMPAIGN_STRATEGY` |
| `/workspace/agent-email` | `EMAIL_CONVERSATION` |
| `/workspace/agent-whatsapp` | `WHATSAPP_CONVERSATION` |
| `/workspace/agent-meeting` | `MEETING_SCHEDULING` |
| `/workspace/agent-knowledge` | `PRODUCT_KNOWLEDGE` |
| `/workspace/agent-compliance` | `COMPLIANCE_POLICY` |

`POST /api/v1/management/workflows/agents/screen` returns the purpose, version `2026.12.1`, policy enabled state, allowlisted tools, timeout, retries, step budget, active and completed counts, the last error code, recent steps, and recent artifacts with provenance and domain type. External send is `BLOCKED_BY_POLICY`.

The screen text is specific: discovery reads stored CRM rows, qualification explains the stored score, campaign preparation stays `NOT_AUTHORIZED`, email and WhatsApp drafts are not sends, meetings require eligible stored evidence, knowledge cites published chunks, and compliance counts are deterministic.
