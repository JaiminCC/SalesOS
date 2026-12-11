# Playwright stability

Configuration: one Chromium worker, `reuseExistingServer: false`, expect timeout 15 seconds, no `retries` setting. A failed test is not retried.

An earlier full run on the tree before the calendar weekday fix failed `calendar.spec.ts` twice and was stopped. Those two failures are not part of the acceptance sequence below.

Acceptance sequence, after the weekday fix, with no further code changes between runs:

| Run | Tests | Passed | Failed | Skipped | Retries | Duration | Exit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 26 | 26 | 0 | 0 | 0 | 252s (4.2m) | 0 |
| 2 | 26 | 26 | 0 | 0 | 0 | 251s (4.2m) | 0 |
| 3 | 26 | 26 | 0 | 0 | 0 | 250s (4.2m) | 0 |

`product-identity.spec.ts` and both mailbox submission tests passed in each run. `responsive.spec.ts` passed in each run. Viewport overflow in `docs/verification/product-phase-2-1/viewport-measurements.json` is 0 for all 36 width, height, and route rows.

The five older screenshots `docs/verification/audit.png`, `restricted-invite.png`, `roles.png`, `signed-in.png`, and `users.png` were restored after the suite rewrote them. Phase 2.1 screenshots were kept.
