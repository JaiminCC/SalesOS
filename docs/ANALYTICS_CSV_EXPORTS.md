# Analytics CSV exports

`analytics.reports.export` builds the CSV on the server from the report's metric rows. Columns are metric, status, value, classification, included, excluded, and note. The body is capped at 500 rows. Cells that start with `=`, `+`, `-`, or `@` receive a leading quote through `neutralizeCsvFormula`.

The same tenant and idempotency key returns the stored artifact. The artifact expires after 24 hours. The response contains the file name and body. It does not contain a filesystem path, a storage URL, a message body, or a credential. A second tenant cannot read the job because the query runs under that tenant's RLS context.
