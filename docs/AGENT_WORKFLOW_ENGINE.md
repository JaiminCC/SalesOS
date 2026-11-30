# Agent workflow engine

Definitions move from `DRAFT` to `ACTIVE` when a version is published. Archive is represented by `ARCHIVED` on the definition state set. A published version row is not updated in place. Publishing again creates the next `version_number`.

A run stores `definition_id`, `version_id`, `goal`, `template_kind`, optional `product_id`, `evidence_mode` (`AUTHENTIC` or `LABELED_FIXTURE`), `max_steps`, and `consumed_steps`.

Supported templates:

- `LEAD_RESEARCH_AND_QUALIFICATION`
- `CAMPAIGN_PREPARATION`
- `INBOUND_ASSISTANCE`
- `MEETING_PREPARATION`
- `QUALIFIED_LEAD_TO_MEETING_PREPARATION`

`startWorkflow` with `defer: true` inserts the run and the outbox row and returns while the run is `ACTIVE`. The API path without defer drains ready steps until a wait, a block, or a terminal state.

There is no cron sender. Schedules are not a delivery channel.
