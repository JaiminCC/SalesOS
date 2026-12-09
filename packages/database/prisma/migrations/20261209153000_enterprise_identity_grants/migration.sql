-- Grants the identity role the MFA tables it must write, and a narrow
-- directory function for the SSO-only gate. Does not grant these tables
-- to the application or worker roles.

GRANT SELECT, INSERT, UPDATE ON TABLE public.mfa_factors, public.recovery_codes TO salesos_identity;
GRANT SELECT ON TABLE public.tenant_security_policies TO salesos_directory;

CREATE OR REPLACE FUNCTION public.tenant_login_policy(target uuid)
RETURNS TABLE (sso_only boolean, mfa_required boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $body$
  SELECT COALESCE(policy.sso_only, false), COALESCE(policy.mfa_required, false)
  FROM public.tenant_security_policies AS policy
  WHERE policy.tenant_id = target;
$body$;

ALTER FUNCTION public.tenant_login_policy(uuid) OWNER TO salesos_directory;
REVOKE ALL ON FUNCTION public.tenant_login_policy(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tenant_login_policy(uuid) TO salesos_identity;
