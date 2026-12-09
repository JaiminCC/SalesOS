# Plan entitlements

Feature flags on a subscription snapshot include `crm.leads`, `campaigns.create`, `agents.execute`, `analytics.reports`, `analytics.schedules`, `analytics.exports`, `enterprise.sso`, and `enterprise.mfa`. `assertEntitlement` denies a feature when the snapshot or a later override says false, and when the trial has expired. `FREE_TRIAL` does not include `enterprise.sso`, so saving an OIDC provider on a trial returns `ENTITLEMENT_DENIED`.

`reserveUsage` locks the tenant and dimension, ignores a duplicate `sourceEventId`, and counts `RESERVED` plus `COMPLETED` against the plan limit. A second distinct event over the limit returns `QUOTA_EXCEEDED`.
