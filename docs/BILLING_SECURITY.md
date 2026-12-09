# Billing security

The sandbox signature is HMAC-SHA256 over `invoiceId|providerEventId|amountMinor|currency|claimedStatus`, keyed by an HMAC of the data encryption key and the label `salesos-sandbox-billing-v1`. A wrong signature returns `PAYMENT_SIGNATURE_INVALID` before any payment row is written. A valid signature with `claimedStatus` `PAID_VERIFIED` returns `SANDBOX_CANNOT_VERIFY_PAYMENT`. A repeated provider event id returns the existing row. Another tenant's invoice list does not include the draft. The integration test covers these cases.
