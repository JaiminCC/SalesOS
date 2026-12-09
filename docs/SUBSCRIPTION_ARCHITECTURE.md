# Subscription architecture

`plan_catalog` holds versioned definitions for `FREE_TRIAL`, `STARTER`, `GROWTH`, `BUSINESS`, and `ENTERPRISE`. Prices are integer minor units. A subscription copies the catalog entitlements, currency, and limits at assignment time. The browser cannot submit an entitlement map.

`ensureTrial` opens a 14-day `FREE_TRIAL` when the tenant has no open subscription. Assigning any other plan requires `platformAuthorized`, which is true only for an active platform operator. Existing open subscriptions are marked `CANCELLED` inside the same tenant transaction. Trial expiry is applied when an entitlement check sees a past `trialEndsAt`.
