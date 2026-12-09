# Platform administration

`list_platform_tenants` returns tenant id, name, slug, and status only when `platform_operators.status` is `ACTIVE` for the caller. Otherwise it returns no rows. The Security Center shows that organization membership does not grant platform access. The integration test observes `operator: false` and an empty tenant list for an ordinary owner.
