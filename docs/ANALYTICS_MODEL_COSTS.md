# Model cost accounting

`usage.calls` counts `llm_usage` rows in the range whose `retry_count` is zero. A retry is not charged again.

`usage.estimated_cost` reports one of four states. A provider row with `usage_source = provider` and `cost_minor` greater than zero is `RECORDED_PROVIDER_CHARGE`. A non-local estimated row is `ESTIMATED_MODEL_COST`. A local or Ollama row is `LOCAL_UNMETERED_COST`: a stored zero means no provider bill was recorded, not that electricity or compute cost is zero. No rows is `UNKNOWN`. No price is invented and no historical usage row is rewritten.

The sum uses the cost already stored on the row. A later price change does not rewrite that stored cost. Reserved agent budget is a different table and is not added to this sum.
