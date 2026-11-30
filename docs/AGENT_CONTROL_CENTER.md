# Agent Control Center

Route: `/workspace/control`. Component: `apps/web/components/management/ControlCenterDesk.jsx`. An unsigned visit tells the operator to sign in and states that external email, WhatsApp, and calendar writes stay blocked.

Signed-in sections: Overview, Directory, Templates, Runs, Inspector, Handoffs, Policy, Analytics. Data comes from the management workflow API. Nothing on this screen is stored in `localStorage`.

Templates can publish and start an authentic run. The Reject send tool button calls `workflows/validate` with `mailbox.send` and shows the rejection code. Policy save sends the directory agent types and keeps external send disabled. Analytics prints emails sent, WhatsApp sent, and external meetings as zero.

Directory rows link to the eight specialist routes. The builder link opens `/workspace/workflow`. The inspector shows provenance, domain type, and an Open domain record button for a campaign, mailbox draft, WhatsApp conversation, or internal meeting. There is no canvas dependency in the web app.

Database ids are not written into the address bar. Open run and resolve handoff put the id in the POST body only.
