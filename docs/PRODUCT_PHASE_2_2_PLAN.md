# Phase 2.2 plan

Baseline `135c7c87713e9f3c4b19a02c42a034fb78888243` on `main`. Phase 2 and Phase 2.1 stay uncommitted. This phase does not start Phase 3, deploy, or commit.

## Stability

1. Keep QUAL-001, QUAL-002, SET-001, SHELL-001, SHELL-002, SHELL-003, and CRM-001 through CRM-004.
2. Trace the Atlas Kit / Beacon Kit editor mismatch through the catalog selection, navigation token, and product detail request.
3. Add a deterministic race: hold the Atlas detail response, let Beacon complete, release Atlas, and require Beacon to remain selected. Repeat that race 10 times in one test. Then reload, open the other product in a second tab, and edit each product.
4. Ignore a late detail response when a newer selection exists. Disable editor and save actions until the loaded record matches the selection.
5. Trace the mailbox submit timeout. Assert the submit response, the stored draft status, the reloaded screen, and five repeated submissions. Do not only raise the toast timeout.

## Connected journey

Extend `connected-journey.spec.ts` on the existing organization. Add the trial display, fictional consent evidence, an audience snapshot, and sequence publication where the current screens support them. Do not replace the journey with separate organizations. Stages that the same journey does not yet perform stay listed as not executed.

## Closeout

Reconcile the capability inventory without treating source inspection as functional proof. Keep PAGE-001 open. Do not change the page size of 20. Run the standard validation commands, then the full Playwright suite three times on the same tree. Document the result. Production launch stays NOT READY.
