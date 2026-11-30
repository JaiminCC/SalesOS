# Sprint 12.1 security review

No new external tool was added. `mailbox.send`, `whatsapp.send`, `campaign.send`, `calendar.event.create`, `calendar.invitation.send`, `http.request`, `shell.exec`, and `sql.execute` still fail `validateWorkflowGraph` with `EXTERNAL_ACTION_BLOCKED` before they can run. A model plan that contains those tools is not published.

Draft save uses the tenant from the session and forced RLS. The navigation type `agent_workflow` checks `agents.read` and, for edit, `agents.workflows.manage`, and loads the definition in the active tenant. Published versions are not updated in place. Approval still rejects the run creator, a second decision, and an expired binding. Revocation sets decision `REVOKED` and is limited to a pending step. Approval does not call a send adapter.

Domain writes use the workflow transaction and the existing tables. Campaign rows stay `NOT_AUTHORIZED` with `live_delivery` false. Mailbox and WhatsApp drafts are not sent. Meeting rows are `DRAFT` and `LOCAL_ONLY`. A client `evidenceMode` of `AUTHENTIC` does not relabel `LOCAL TEST DATA`, `STUB_TESTED`, `GMAIL`, or `MICROSOFT_GRAPH` as `AUTHENTIC_PROVIDER_EVENT`.

The lease commit checks `lease_version` and `lease_until` after `SELECT FOR UPDATE`. A late worker cannot insert a second artifact. Budget recovery decrements `consumed_steps` when an expired claim had no artifact.

Inspector responses include provenance, domain type, and domain id. They do not include the draft body, provider tokens, or the raw model prompt. A trace reader can inspect a run and still receives 403 from the mailbox draft API. Another organization's direct get for a campaign, draft, conversation, or meeting returns 404. A suspended membership loses the organization context and the next workflow call returns 403. Error codes are the API exception codes already used by the workflow service.

LIVE EMAIL — NOT AUTHORIZED. LIVE WHATSAPP — NOT AUTHORIZED. LIVE CALENDAR WRITES — NOT AUTHORIZED.
