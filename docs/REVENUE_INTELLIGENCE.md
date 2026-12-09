# Revenue intelligence

Before this sprint the schema had no opportunity, deal, invoice, or payment table. Sprint 13 adds `sales_opportunities` plus stage and amount history. A row is created only through `POST /api/v1/management/analytics/opportunities` with `analytics.revenue.manage`. Qualification score is not a probability. An agent prediction does not create a won deal.

Open stages `OPEN`, `QUALIFYING`, and `MEETING` contribute to pipeline. `WON` contributes to won value. `LOST` contributes to neither. Amounts are integer minor units with an explicit currency. An empty table is `INSUFFICIENT_DATA`, not zero dollars.

Recognized revenue is `UNAVAILABLE`. There is no invoice or payment source, and a won opportunity is not recognition.
