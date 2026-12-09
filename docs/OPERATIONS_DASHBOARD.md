# Operations dashboard

The Security Center operations section shows Redis status, queue depth, and backup runs. Incidents are created with `POST /api/v1/management/enterprise/incidents/open` and are not emailed. Platform operators and tenant owners with `enterprise.operations.read` can open the section. Infrastructure passwords are not included.
