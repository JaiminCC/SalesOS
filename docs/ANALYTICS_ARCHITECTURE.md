# Analytics architecture

PostgreSQL is the source of truth. Redis is used only for the existing BullMQ queue. Dashboard reads call `analyticsBundle`, which sets the tenant and runs `readAnalytics`. Snapshots are a stored copy of that bundle, replaced by unique key.

The API module is `apps/api/src/analytics`. Guards are `SessionGuard` and `PermissionGuard`. The web desk calls `managementRequest`, which sends the session cookie and the CSRF header. Report and opportunity navigation types are registered. The desk itself uses section state and does not put a database id in the URL.

Indexes already present on the source tables stay in use. New uniqueness is on the snapshot, the export job, and source freshness. Queries are tenant-filtered by RLS and bounded by the requested range. There is no cross-tenant cache.
