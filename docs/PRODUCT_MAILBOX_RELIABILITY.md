# Mailbox submission reliability

## What the failing run showed

`mailbox.spec.ts` clicked `Submit for review` and waited 15 seconds for the toast `Submitted for review. Nothing was sent.` The screenshot at timeout still showed `Status DRAFT`, the same button, and no error alert. An isolated rerun passed in 15.6 seconds. The full-suite failure therefore happened while the draft was still `DRAFT`.

That snapshot does not prove the request never started. It proves the screen had not observed a successful submit. The toast is cleared after a few seconds and was the only assertion. A slow response, or a click against a draft record that had not finished loading, both leave `Status DRAFT` with no error. Raising the 15 second toast timeout would not show whether a row was stored.

## Fix

- The draft detail is cleared when a new detail load starts. The edit form and `Submit for review` are not available until the loaded draft id matches the navigation token.
- Submit posts that draft id, reloads `drafts/get` for the same id, and only then shows the toast. The screen renders `Status PENDING_REVIEW`.
- The desk test waits for `POST /management/drafts/submit`, requires `data.status` of `PENDING_REVIEW`, reloads the draft, and reads `mailbox_drafts.status` for that organization and subject.
- A separate test creates one capture mailbox and submits five drafts. Each iteration checks the response, the reloaded status, and, at the end, five `PENDING_REVIEW` rows.

## Results

| Execution | Iterations | Passed | Failed |
| --- | --- | --- | --- |
| Targeted five-draft test | 5 submits | 5 | 0 |
| Desk test inside full-suite runs 1–3 | 1 submit each run | 3 | 0 |
| Five-draft test inside full-suite runs 1–3 | 5 submits each run | 15 | 0 |

No retry was configured. The original 15 second toast failure was not reproduced after the screen waits for the loaded draft and refreshes it from the submit result.
