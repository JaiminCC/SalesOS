# Secrets management

Application secrets stay in the environment. The repository does not contain production passwords. OIDC client secrets and billing emails are encrypted with `DATA_ENCRYPTION_KEY` before they are stored. APIs return provider status and client id, not the secret. Structured logs redact keys whose names match password, token, secret, authorization, or ciphertext. TOTP secrets are not written to security events.

Rotation means generating a new environment value, re-encrypting stored secrets with a dedicated job, and revoking the old provider credential. That re-encryption job is not automated in this sprint. Frontend bundles must not receive `DATA_ENCRYPTION_KEY`.
