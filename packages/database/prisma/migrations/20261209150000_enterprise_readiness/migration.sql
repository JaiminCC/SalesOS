-- Sprint 14 enterprise readiness. Forward-only.
-- Identity tables stay off the application role. Tenant tables use forced RLS.
-- salesos_directory privileges are not widened beyond function ownership and the
-- grants this migration names.

ALTER TABLE public.mfa_factors
  ADD COLUMN last_accepted_step bigint;

CREATE TABLE public.mfa_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mfa_challenge_attempts_check CHECK (attempts >= 0)
);

CREATE TABLE public.plan_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  version integer NOT NULL,
  name text NOT NULL,
  currency char(3) NOT NULL,
  price_minor integer NOT NULL,
  seats integer NOT NULL,
  crm_lead_limit integer NOT NULL,
  workflow_limit integer NOT NULL,
  ai_token_limit integer NOT NULL,
  report_limit integer NOT NULL,
  schedule_limit integer NOT NULL,
  storage_mb integer NOT NULL,
  entitlements jsonb NOT NULL,
  support_level text NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE',
  CONSTRAINT plan_catalog_code_version UNIQUE (code, version),
  CONSTRAINT plan_catalog_price_check CHECK (price_minor >= 0),
  CONSTRAINT plan_catalog_status_check CHECK (status IN ('ACTIVE', 'RETIRED'))
);

CREATE TABLE public.tenant_security_policies (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  mfa_required boolean NOT NULL DEFAULT false,
  sso_only boolean NOT NULL DEFAULT false,
  password_min_length integer NOT NULL DEFAULT 12,
  session_idle_minutes integer NOT NULL DEFAULT 30,
  lockout_threshold integer NOT NULL DEFAULT 8,
  invitation_ttl_hours integer NOT NULL DEFAULT 168,
  retention_days integer NOT NULL DEFAULT 30,
  time_zone text NOT NULL DEFAULT 'UTC',
  date_format text NOT NULL DEFAULT 'YYYY-MM-DD',
  time_format text NOT NULL DEFAULT '24h',
  business_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT security_password_floor CHECK (password_min_length >= 12)
);

CREATE TABLE public.oidc_providers (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  provider_key text NOT NULL,
  kind text NOT NULL,
  display_name text NOT NULL,
  issuer text NOT NULL,
  client_id text NOT NULL,
  secret_ciphertext bytea NOT NULL,
  redirect_uris text[] NOT NULL,
  status text NOT NULL DEFAULT 'DISABLED',
  discovery jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, provider_key),
  CONSTRAINT oidc_kind_check CHECK (kind IN ('LOCAL_TEST', 'ENTRA', 'GOOGLE', 'GENERIC')),
  CONSTRAINT oidc_status_check CHECK (status IN ('DISABLED', 'ENABLED', 'CONFIGURED_UNVERIFIED'))
);

CREATE TABLE public.oidc_account_links (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL,
  user_id uuid NOT NULL,
  subject_hash text NOT NULL,
  linked_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, provider_id, subject_hash)
);

CREATE TABLE public.oidc_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  provider_id uuid NOT NULL,
  state_hash text NOT NULL UNIQUE,
  nonce_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.subscriptions (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  plan_code text NOT NULL,
  plan_version integer NOT NULL,
  status text NOT NULL,
  trial_ends_at timestamptz,
  period_end timestamptz,
  cancel_at timestamptz,
  entitlements jsonb NOT NULL,
  currency char(3) NOT NULL,
  seats integer NOT NULL,
  crm_lead_limit integer NOT NULL,
  workflow_limit integer NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT subscription_status_check CHECK (status IN ('TRIALING', 'ACTIVE', 'PENDING_CANCELLATION', 'CANCELLED', 'GRACE', 'SUSPENDED', 'EXPIRED'))
);

CREATE UNIQUE INDEX subscriptions_one_open
  ON public.subscriptions (tenant_id)
  WHERE status IN ('TRIALING', 'ACTIVE', 'GRACE', 'PENDING_CANCELLATION');

CREATE TABLE public.subscription_events (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL,
  action text NOT NULL,
  actor_id uuid NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE public.entitlement_overrides (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  feature_key text NOT NULL,
  allowed boolean NOT NULL,
  reason text NOT NULL,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE public.usage_meter_entries (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  dimension text NOT NULL,
  source_event_id text NOT NULL,
  amount integer NOT NULL,
  state text NOT NULL,
  period_start date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, dimension, source_event_id),
  CONSTRAINT usage_amount_check CHECK (amount > 0),
  CONSTRAINT usage_state_check CHECK (state IN ('RESERVED', 'COMPLETED', 'RELEASED'))
);

CREATE TABLE public.billing_accounts (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  contact_name text NOT NULL,
  contact_email_hmac text NOT NULL,
  contact_email_ciphertext bytea NOT NULL,
  address jsonb NOT NULL DEFAULT '{}'::jsonb,
  tax_profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  currency char(3) NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.invoices (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  number text NOT NULL,
  status text NOT NULL,
  currency char(3) NOT NULL,
  total_minor integer NOT NULL,
  issued_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, number),
  CONSTRAINT invoice_total_check CHECK (total_minor >= 0),
  CONSTRAINT invoice_status_check CHECK (status IN ('DRAFT', 'ISSUED', 'PAYMENT_PENDING', 'PAID_VERIFIED', 'FAILED', 'REFUNDED', 'VOID'))
);

CREATE TABLE public.invoice_lines (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL,
  description text NOT NULL,
  quantity integer NOT NULL,
  unit_minor integer NOT NULL,
  amount_minor integer NOT NULL,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT invoice_line_amount_check CHECK (quantity > 0 AND unit_minor >= 0 AND amount_minor >= 0 AND amount_minor = quantity * unit_minor)
);

CREATE TABLE public.payment_events (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  invoice_id uuid,
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  status text NOT NULL,
  amount_minor integer NOT NULL,
  currency char(3) NOT NULL,
  evidence text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, provider, provider_event_id),
  CONSTRAINT payment_status_check CHECK (status IN ('SANDBOX_RECORDED', 'REJECTED', 'PAYMENT_PENDING', 'PAID_VERIFIED', 'FAILED', 'REFUNDED'))
);

CREATE TABLE public.integration_configurations (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  status text NOT NULL,
  verification_status text NOT NULL,
  last_verified_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT false,
  owner_user_id uuid NOT NULL,
  credential_hint text NOT NULL DEFAULT '',
  callback_url text NOT NULL DEFAULT '',
  scopes text[] NOT NULL DEFAULT ARRAY[]::text[],
  webhook_status text NOT NULL DEFAULT 'NOT_CONFIGURED',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, provider)
);

CREATE TABLE public.feature_flags (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  flag_key text NOT NULL,
  enabled boolean NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, flag_key)
);

CREATE TABLE public.user_preferences (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  display_name text NOT NULL DEFAULT '',
  time_zone text NOT NULL DEFAULT 'UTC',
  date_format text NOT NULL DEFAULT 'YYYY-MM-DD',
  time_format text NOT NULL DEFAULT '24h',
  language text NOT NULL DEFAULT 'en',
  email_opt_in boolean NOT NULL DEFAULT false,
  dashboard jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
);

CREATE TABLE public.enterprise_incidents (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  severity text NOT NULL,
  status text NOT NULL,
  title text NOT NULL,
  source text NOT NULL,
  component text NOT NULL,
  started_at timestamptz NOT NULL,
  resolved_at timestamptz,
  assignee_id uuid,
  postmortem_ref text NOT NULL DEFAULT '',
  created_by uuid NOT NULL,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT incident_severity_check CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  CONSTRAINT incident_status_check CHECK (status IN ('OPEN', 'MITIGATING', 'RESOLVED'))
);

CREATE TABLE public.enterprise_incident_notes (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL,
  body text NOT NULL,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE public.platform_operators (
  user_id uuid PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT platform_operator_status_check CHECK (status IN ('ACTIVE', 'REVOKED'))
);

CREATE TABLE public.backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL,
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  checksum text NOT NULL DEFAULT '',
  byte_size integer NOT NULL DEFAULT 0,
  destination_kind text NOT NULL,
  error text NOT NULL DEFAULT '',
  CONSTRAINT backup_status_check CHECK (status IN ('RUNNING', 'SUCCEEDED', 'FAILED'))
);

CREATE TABLE public.platform_feature_flags (
  flag_key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_feature_flags (flag_key, enabled)
VALUES ('external_send_enabled', false)
ON CONFLICT DO NOTHING;

INSERT INTO public.plan_catalog (
  code, version, name, currency, price_minor, seats, crm_lead_limit, workflow_limit,
  ai_token_limit, report_limit, schedule_limit, storage_mb, entitlements, support_level, status
) VALUES
  ('FREE_TRIAL', 1, 'Free trial', 'USD', 0, 5, 1000, 100, 100000, 20, 2, 100,
    '{"crm.leads":true,"campaigns.create":true,"agents.execute":true,"analytics.reports":true,"analytics.schedules":true,"analytics.exports":true,"enterprise.sso":false,"enterprise.mfa":true}'::jsonb,
    'COMMUNITY', 'ACTIVE'),
  ('STARTER', 1, 'Starter', 'USD', 4900, 10, 5000, 500, 500000, 50, 5, 1000,
    '{"crm.leads":true,"campaigns.create":true,"agents.execute":true,"analytics.reports":true,"analytics.schedules":false,"analytics.exports":true,"enterprise.sso":false,"enterprise.mfa":true}'::jsonb,
    'STANDARD', 'ACTIVE'),
  ('GROWTH', 1, 'Growth', 'USD', 14900, 25, 20000, 2000, 2000000, 200, 20, 5000,
    '{"crm.leads":true,"campaigns.create":true,"agents.execute":true,"analytics.reports":true,"analytics.schedules":true,"analytics.exports":true,"enterprise.sso":false,"enterprise.mfa":true}'::jsonb,
    'STANDARD', 'ACTIVE'),
  ('BUSINESS', 1, 'Business', 'USD', 39900, 100, 100000, 10000, 10000000, 1000, 100, 20000,
    '{"crm.leads":true,"campaigns.create":true,"agents.execute":true,"analytics.reports":true,"analytics.schedules":true,"analytics.exports":true,"enterprise.sso":true,"enterprise.mfa":true}'::jsonb,
    'PRIORITY', 'ACTIVE'),
  ('ENTERPRISE', 1, 'Enterprise', 'USD', 0, 1000, 1000000, 100000, 100000000, 10000, 1000, 100000,
    '{"crm.leads":true,"campaigns.create":true,"agents.execute":true,"analytics.reports":true,"analytics.schedules":true,"analytics.exports":true,"enterprise.sso":true,"enterprise.mfa":true}'::jsonb,
    'DEDICATED', 'ACTIVE');

GRANT SELECT ON TABLE public.plan_catalog, public.platform_feature_flags TO salesos_app, salesos_worker;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.tenant_security_policies, public.oidc_providers, public.oidc_account_links,
  public.subscriptions, public.subscription_events, public.entitlement_overrides, public.usage_meter_entries,
  public.billing_accounts, public.invoices, public.invoice_lines, public.payment_events,
  public.integration_configurations, public.feature_flags, public.user_preferences,
  public.enterprise_incidents, public.enterprise_incident_notes
TO salesos_app, salesos_worker;

GRANT SELECT, INSERT, UPDATE ON TABLE public.mfa_challenges TO salesos_identity;
GRANT SELECT, INSERT, UPDATE ON TABLE public.platform_operators, public.backup_runs, public.platform_feature_flags TO salesos_identity;
GRANT SELECT ON TABLE public.oidc_providers, public.oidc_account_links, public.tenants TO salesos_directory;
GRANT INSERT, UPDATE, SELECT ON TABLE public.oidc_transactions TO salesos_directory;
GRANT SELECT ON TABLE public.platform_operators TO salesos_directory;

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'tenant_security_policies', 'oidc_providers', 'oidc_account_links', 'subscriptions', 'subscription_events',
    'entitlement_overrides', 'usage_meter_entries', 'billing_accounts', 'invoices', 'invoice_lines', 'payment_events',
    'integration_configurations', 'feature_flags', 'user_preferences', 'enterprise_incidents', 'enterprise_incident_notes'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON public.%I USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, name);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.begin_oidc_login(
  organization_slug text, provider_key text, state_hash text, nonce_hash text, expires_at timestamptz
) RETURNS TABLE (organization_id uuid, provider_id uuid, issuer text, client_id text, redirect_uri text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $body$
DECLARE
  found_tenant uuid;
  found_provider uuid;
  found_issuer text;
  found_client text;
  found_redirect text;
BEGIN
  SELECT id INTO found_tenant FROM public.tenants WHERE slug = organization_slug AND status = 'ACTIVE';
  IF found_tenant IS NULL THEN
    RETURN;
  END IF;
  SELECT provider.id, provider.issuer, provider.client_id, provider.redirect_uris[1]
    INTO found_provider, found_issuer, found_client, found_redirect
  FROM public.oidc_providers AS provider
  WHERE provider.tenant_id = found_tenant
    AND provider.provider_key = begin_oidc_login.provider_key
    AND provider.status = 'ENABLED'
    AND provider.kind = 'LOCAL_TEST';
  IF found_provider IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.oidc_transactions (organization_id, provider_id, state_hash, nonce_hash, expires_at)
  VALUES (found_tenant, found_provider, begin_oidc_login.state_hash, begin_oidc_login.nonce_hash, begin_oidc_login.expires_at);
  organization_id := found_tenant;
  provider_id := found_provider;
  issuer := found_issuer;
  client_id := found_client;
  redirect_uri := found_redirect;
  RETURN NEXT;
END;
$body$;

CREATE OR REPLACE FUNCTION public.oidc_verification_material(state_hash text)
RETURNS TABLE (
  organization_id uuid, provider_id uuid, issuer text, client_id text, secret_ciphertext bytea,
  nonce_hash text, redirect_uri text, status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $body$
  SELECT transaction.organization_id, provider.id, provider.issuer, provider.client_id, provider.secret_ciphertext,
         transaction.nonce_hash, provider.redirect_uris[1], provider.status
  FROM public.oidc_transactions AS transaction
  JOIN public.oidc_providers AS provider
    ON provider.tenant_id = transaction.organization_id
   AND provider.id = transaction.provider_id
  WHERE transaction.state_hash = oidc_verification_material.state_hash
    AND transaction.used_at IS NULL
    AND transaction.expires_at > now();
$body$;

CREATE OR REPLACE FUNCTION public.consume_oidc_login(state_hash text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog
AS $body$
  UPDATE public.oidc_transactions
  SET used_at = now()
  WHERE state_hash = consume_oidc_login.state_hash
    AND used_at IS NULL;
$body$;

CREATE OR REPLACE FUNCTION public.list_platform_tenants(actor uuid)
RETURNS TABLE (id uuid, name text, slug text, status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $body$
  SELECT tenant.id, tenant.name, tenant.slug, tenant.status
  FROM public.tenants AS tenant
  WHERE EXISTS (
    SELECT 1 FROM public.platform_operators AS operator
    WHERE operator.user_id = actor AND operator.status = 'ACTIVE'
  )
  ORDER BY tenant.name;
$body$;

ALTER FUNCTION public.begin_oidc_login(text, text, text, text, timestamptz) OWNER TO salesos_directory;
ALTER FUNCTION public.oidc_verification_material(text) OWNER TO salesos_directory;
ALTER FUNCTION public.consume_oidc_login(text) OWNER TO salesos_directory;
ALTER FUNCTION public.list_platform_tenants(uuid) OWNER TO salesos_directory;

REVOKE ALL ON FUNCTION public.begin_oidc_login(text, text, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.oidc_verification_material(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consume_oidc_login(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_platform_tenants(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.begin_oidc_login(text, text, text, text, timestamptz) TO salesos_identity;
GRANT EXECUTE ON FUNCTION public.oidc_verification_material(text) TO salesos_identity;
GRANT EXECUTE ON FUNCTION public.consume_oidc_login(text) TO salesos_identity;
GRANT EXECUTE ON FUNCTION public.list_platform_tenants(uuid) TO salesos_identity;

INSERT INTO public.role_permissions (tenant_id, role_id, permission)
SELECT role.tenant_id, role.id, permission.permission
FROM public.roles AS role
CROSS JOIN (VALUES
  ('enterprise.security.read'), ('enterprise.security.manage'),
  ('enterprise.billing.read'), ('enterprise.billing.manage'),
  ('enterprise.integrations.manage'), ('enterprise.operations.read')
) AS permission(permission)
WHERE role.name IN ('OWNER', 'ADMIN', 'Owner', 'Admin')
ON CONFLICT DO NOTHING;
