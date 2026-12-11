# Connected business acceptance

Test: `apps/web/e2e/connected-journey.spec.ts`.

Organization: `SalesOS Phase 2.1 Acceptance` plus a timestamp. One owner creates the records. One invited sales user accepts the captured invitation, switches into that organization, and sees the same company and product.

| Stage | Result | Evidence |
| --- | --- | --- |
| Register owner and create the organization | Passed | Workspace name matches the created organization. |
| Create product, ICP, positioning, knowledge, and publish a version | Passed | `Product created.`, `ICP added.`, `Document approved.`, `Version published.` |
| Create company, contact, and lead for that product | Passed | Harbor Freight is selected on the contact and the lead. Consent is unknown until the evidence action below. |
| Qualify, record a human override, and check eligibility | Passed | Score toast, override toast, and `Nothing was sent.` |
| Create campaign, internal template, and country segment | Passed | Campaign save, template save, preview counts, segment save. |
| Campaign analytics | Passed | `Sent NOT AVAILABLE`. No `SEND NOW` control. |
| Save a report, save an opportunity, export CSV | Passed | Report name, pipeline-not-revenue copy, export stays inside SalesOS. |
| Lead qualification labeled fixture | Passed | `BLOCKED_BY_POLICY` and `This is not a model execution.` |
| Record fictional consent on Ada North | Passed | `Consent UNKNOWN` is visible first. Then `Consent KNOWN. Source FICTIONAL_LOCAL.` The audit row is written by `contacts/consent`. The journey does not open Audit Logs. |
| Trial subscription | Passed as a screen label | Security Center shows `FREE_TRIAL` and `TRIALING`. No separate trial button was added. The test does not count subscription rows. |
| Audience snapshot and sequence publication | Passed as screen results | Snapshot toast and `Sequence version published.` Membership of the lead and a personalized draft were not queried. |
| Reviewer joins the same organization | Passed | Reviewer sees Harbor Freight and Field Kit. |

Not executed in this journey, and not claimed:

- Campaign approval by the reviewer, internal simulation, and a personalized draft. `campaign.spec.ts` still covers preparation on another organization.
- Mailbox fixture, WhatsApp fixture, and the internal meeting journey on this organization. Those specs use their own organizations.
- Usage metering, audit-history inspection, and analytics totals checked against the database.
- A real model call.

The lead, product, campaign, and report belong to the same organization because the reviewer reads them after switching into it. The journey does not manufacture a link the domain model does not store. The opportunity is pipeline value, not recognized revenue, and is not asserted as a foreign key to the lead.
