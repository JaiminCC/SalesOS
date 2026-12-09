# Campaign intelligence

`campaign.total` counts campaign rows. `campaign.drafts` counts state `DRAFT`. `campaign.approved` counts state `APPROVED`. `campaign.simulations` counts `COMPLETED_SIMULATION` and is status `SIMULATED`. `campaign.draft_rows` counts `campaign_drafts` created in the range. `campaign.delivery` is `UNAVAILABLE`.

Sent, open, click, reply, and delivery rates are not calculated. A missing reply is not zero interest. Approval does not authorize sending. `live_delivery` is not read as success.
