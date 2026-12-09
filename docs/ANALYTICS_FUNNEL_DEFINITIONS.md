# Analytics funnel definitions

The funnel table is the current population of `crm_leads.stage`, plus the count of `crm_stage_history` rows whose `to_stage` was written inside the selected range. Those two numbers are labeled separately. They are not a conversion rate.

Conversion uses the leads created in the range as the cohort. If that set is empty, the status is `INSUFFICIENT_DATA`. If any cohort lead has no stage-history row, the status is `HISTORY_INCOMPLETE` and the numerator is null. The current stage is not used to invent the missing transition. When every cohort lead has history, the numerator is the count of those leads and the status is `ACTUAL`.

There is no won-deal stage in the CRM lifecycle. `CONVERTED` is a lead stage, not revenue.
