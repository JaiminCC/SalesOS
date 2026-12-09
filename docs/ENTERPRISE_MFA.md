# Enterprise MFA

TOTP uses HMAC-SHA1, a 30-second step, and six digits. Enrollment returns a base64url setup key and an `otpauth://` URI. The server stores the encrypted secret and does not log it. Confirmation requires a current code. The accepted step is stored and a code for that step or an older step is rejected.

Eight recovery codes are returned once. Only their SHA-256 hashes are stored. A used code cannot be used again. Disabling MFA requires the account password and a current authenticator code.

The authenticator image is the URI, not a generated bitmap. An authenticator app can scan a QR code produced from that URI by the operator's own tool.
