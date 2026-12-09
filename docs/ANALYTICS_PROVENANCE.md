# Analytics provenance

Inbound mail and WhatsApp origins are classified in the query:

- `REAL_PROVIDER_VERIFIED` is `PROVIDER_VERIFIED`.
- `LOCAL_CAPTURE`, `LOCAL_TESTED`, `GMAIL`, and `MICROSOFT_GRAPH` are `LOCAL_CAPTURE`.
- Text matching stub, fixture, or local test is `STUB_TEST`.
- Anything else is `UNKNOWN` and is not added to the genuine counts.

Provider-accepted email requires `acceptance_state` of `ACCEPTED` or `PROVIDER_ACCEPTED`. An attempt without that state does not increment `email.sent`. External meetings require a non-null `provider_event_id`. This environment has no authorized provider writes, so those metrics stay `UNAVAILABLE`.

Campaign simulations use status `SIMULATED`. Drafts use `INTERNAL_ONLY`. Default executive metrics do not include fixture or capture counts. A source breakdown with fewer than five rows is returned as key `SUPPRESSED` and status `SMALL_COHORT`. The total lead count is not suppressed.
