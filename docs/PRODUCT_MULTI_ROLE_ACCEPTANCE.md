# Multi-role acceptance

Phase 2.1 adds one new negative path and one same-organization reviewer path.

`crm-surfaces.spec.ts` invites a user, changes that member to `VIEWER`, and asserts the role change revokes the session. After signing in again and switching into the owner organization, `POST /api/v1/management/suppression/create` returns 403. The Add suppression button is absent. The denial is the API status, not the hidden button.

`connected-journey.spec.ts` invites a sales user with the existing invite, which assigns `SALES_AGENT`. That user accepts the captured invitation and can read the owner's company and product. This is positive access for the invited member. It is not a billing denial.

Already covered by the existing suite, and not repeated as new cases in this phase:

- A creator cannot self-approve a workflow (`workflows.spec.ts`).
- Another organization cannot see the first organization's campaigns, products, or analytics records.

Not executed in Phase 2.1:

- Billing user versus sales user on invoice bodies.
- Platform operator versus ordinary owner.
- Suspended member with an existing session, beyond the session revocation already asserted for the viewer role change.
- Report access versus message-body access.

Those gaps keep the multi-role result partial. Hidden buttons are not treated as the security proof for the viewer denial.
