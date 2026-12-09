# Meeting intelligence

`meetings.internal` counts `calendar_meetings`. That is an internal record, status `INTERNAL_ONLY`. `meetings.held` counts outcome `HELD`. `meetings.no_show` counts outcome `NO_SHOW`. A proposal or a booking without an outcome is neither.

`meetings.external` counts `calendar_external_links` with a provider event id. The calendar gate keeps that id null, so the metric is `UNAVAILABLE` in this environment. An internal booking is not proof that an attendee received an invitation.
