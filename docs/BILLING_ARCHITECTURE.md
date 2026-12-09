# Billing architecture

Billing accounts store the contact email as an HMAC and ciphertext. Invoices are created as `DRAFT` in the account currency. Issuing is allowed only from `DRAFT`. Amounts are integers. A quantity times unit price that is not a safe integer is rejected. A sandbox event records `SANDBOX_RECORDED` and `LOCAL_SANDBOX_FIXTURE`. If the invoice was `ISSUED`, it moves to `PAYMENT_PENDING`. It does not become `PAID_VERIFIED`.
