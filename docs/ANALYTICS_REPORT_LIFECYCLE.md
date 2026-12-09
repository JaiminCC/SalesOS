# Analytics report lifecycle

A saved report has its own identity. Saving the first time creates version 1. A later edit appends a version. The previous version row stays. A generated run stores the metric result that was computed for that version. Editing the definition does not rewrite that stored result.

Clone creates a new report and copies the latest definition into version 1 of the copy. The copy does not share the source identity or its runs.

Archive sets the report state to `ARCHIVED`. Runs, versions, and export artifacts remain. A schedule that still points at an archived report fails its next execution with `REPORT_ARCHIVED` instead of producing a new success.

The list is loaded from the server. Page sizes are 10, 25, 50, and 100. The response includes the total. Search matches the name. State is `ACTIVE` or `ARCHIVED`. Sort is limited to name, updated time, and state. The browser does not receive the tenant's full report table.

Preview is a report run. Export builds the CSV for that definition through the existing export path. The schedule screen lists the tenant's schedules and their run status.
