# Enterprise Security Center

The signed-in Security Center is `apps/web/components/management/EnterpriseDesk.jsx`. It loads overview, sessions, authentication events, MFA enrollment, billing, usage, operations, platform access, and incidents from `/api/v1/management/enterprise/*`. Secrets typed into provider forms are not returned by the list endpoints.

The signed-out Security Center remains the demonstration in `Enterprise.jsx`.
