# Evidence provenance

A run may store `evidenceMode` `AUTHENTIC` or `LABELED_FIXTURE`. That flag is not provider proof. `LABELED_FIXTURE` forces mailbox and WhatsApp classification to `STUB_TEST` and blocks a meeting.

For `AUTHENTIC`, `classifyStoredEvidence` reads the stored source string:

| Stored value | Class |
|---|---|
| Empty | `UNKNOWN` |
| `SYNTHETIC_DEMO` | `SYNTHETIC_DEMO` |
| Contains `FIXTURE` or `STUB`, or equals `LOCAL TEST DATA` | `STUB_TEST` |
| `LOCAL_CAPTURE` or `LOCAL_TESTED` | `LOCAL_CAPTURE` |
| Exact `REAL_PROVIDER_VERIFIED` | `AUTHENTIC_PROVIDER_EVENT` |
| `MANUAL`, `USER PROVIDED DATA`, or `AUTHENTIC_INTERNAL_RECORD` | `AUTHENTIC_INTERNAL_RECORD` |
| `GMAIL`, `MICROSOFT_GRAPH`, or `META` | `LOCAL_CAPTURE` |

`GMAIL` and `MICROSOFT_GRAPH` are not provider-verified. This workspace has no live provider verification. A model-accepted plan is `MODEL_ACCEPTED` on the workflow version. It does not mark customer interest or a provider event.

`evidenceAllowsMeeting` is false for a labeled fixture. It is true only when a stored class is `LOCAL_CAPTURE` or `AUTHENTIC_PROVIDER_EVENT`. The composite meeting step has condition `evidence-present` and does not continue from imaginary engagement.
