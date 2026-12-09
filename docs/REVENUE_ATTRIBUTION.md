# Revenue attribution

No path is inferred from timestamps. Campaign preparation does not receive revenue credit.

`confirmAttribution` stores a link only when the opportunity exists in the same tenant and the subject type is `crm_lead`, `campaign`, or `calendar_meeting`. The basis is `MANUAL` and `confirmed_by` is the caller. Without that row the dashboard says `ATTRIBUTION_UNKNOWN`.
