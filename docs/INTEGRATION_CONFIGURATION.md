# Integration configuration

Saving an integration sets `verificationStatus` to `NOT_VERIFIED` and `enabled` to false. The list response includes provider, status, verification, callback, scopes, and webhook status. It does not include a secret. Existing live email, WhatsApp, and calendar gates remain closed. A feature flag named `external_send_enabled` is stored false at the platform level and cannot authorize an external action by itself.
