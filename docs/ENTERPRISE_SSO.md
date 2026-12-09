# Enterprise SSO

`begin_oidc_login` runs as `salesos_directory` and returns public provider fields only for an active tenant and an enabled `LOCAL_TEST` provider. State and nonce are stored as hashes. The callback checks the nonce hash, decrypts the client secret, and verifies an HS256 token for issuer, audience, nonce, expiry with 60 seconds of skew, and `email_verified: true`. The state is then consumed. A second callback with the same state is rejected.

The first successful token returns `LINK_REQUIRED`. `POST /api/v1/auth/oidc/link` binds the hashed subject to the signed-in user. A matching email does not create the link. Entra, Google, and generic records stay `CONFIGURED_UNVERIFIED` and cannot start login. Redirect URIs must be https, or http on localhost or 127.0.0.1, with no user, password, or fragment.

SAML is a separate integration. This sprint does not parse assertions.
