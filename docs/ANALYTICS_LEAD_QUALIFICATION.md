# Lead qualification analytics

Qualified means the current stage is `QUALIFIED` or `SALES_ACCEPTED`. Review required means `REVIEW_REQUIRED`. Neither is a customer.

`crm.suppressed` counts `suppression_state = SUPPRESSED`. `crm.human_owned` counts `eligibility_state = HUMAN_OWNED`. Both remain inside the active population. The limitation text says they are excluded from preparation eligibility.

Grade and source groupings come from `groupBy` on the lead row. A group smaller than five is returned as `SUPPRESSED`. Industry, geography, and company size are not separate metrics in this sprint because the lead query does not treat a blank account attribute as a known distribution. `quality.unrated` counts grade `UNRATED`.
