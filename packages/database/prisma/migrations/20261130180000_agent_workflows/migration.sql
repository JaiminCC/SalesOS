-- Durable internal workflow orchestration. External sends stay unauthorized.

CREATE TABLE public.agent_workflow_definitions (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  template_kind text NOT NULL,
  state text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT agent_workflow_definition_state_check CHECK (state IN ('DRAFT', 'ACTIVE', 'ARCHIVED'))
);

CREATE TABLE public.agent_workflow_versions (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  version_number integer NOT NULL,
  graph jsonb NOT NULL,
  origin text NOT NULL,
  published_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, definition_id, version_number),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES public.agent_workflow_definitions (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT agent_workflow_origin_check CHECK (origin IN ('TEMPLATE', 'MODEL_ACCEPTED'))
);

CREATE TABLE public.agent_workflow_runs (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  version_id uuid NOT NULL,
  goal text NOT NULL,
  template_kind text NOT NULL,
  product_id uuid,
  state text NOT NULL,
  evidence_mode text NOT NULL,
  max_steps integer NOT NULL,
  consumed_steps integer NOT NULL DEFAULT 0,
  lease_version integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES public.agent_workflow_definitions (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, version_id) REFERENCES public.agent_workflow_versions (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT agent_workflow_run_state_check CHECK (state IN (
    'ACTIVE', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED', 'WAITING_APPROVAL', 'WAITING_EXTERNAL_EVIDENCE', 'BLOCKED', 'BUDGET_EXCEEDED'
  )),
  CONSTRAINT agent_workflow_evidence_check CHECK (evidence_mode IN ('AUTHENTIC', 'LABELED_FIXTURE')),
  CONSTRAINT agent_workflow_budget_check CHECK (max_steps > 0 AND max_steps <= 16 AND consumed_steps >= 0)
);

CREATE TABLE public.agent_workflow_steps (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  step_key text NOT NULL,
  agent_type text NOT NULL,
  tool_name text NOT NULL,
  state text NOT NULL,
  depends_on jsonb NOT NULL,
  approval text NOT NULL,
  attempt integer NOT NULL DEFAULT 0,
  lease_version integer NOT NULL DEFAULT 0,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, run_id, step_key),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.agent_workflow_runs (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT agent_workflow_step_state_check CHECK (state IN (
    'PENDING', 'READY', 'RUNNING', 'WAITING_DEPENDENCY', 'WAITING_APPROVAL', 'WAITING_EXTERNAL_EVIDENCE',
    'RETRY_SCHEDULED', 'BLOCKED', 'COMPLETED', 'FAILED', 'CANCELLED'
  ))
);

CREATE TABLE public.agent_context_artifacts (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  step_key text NOT NULL,
  producer text NOT NULL,
  artifact_type text NOT NULL,
  schema_version integer NOT NULL DEFAULT 1,
  body jsonb NOT NULL,
  origin text NOT NULL,
  content_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, run_id, step_key),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.agent_workflow_runs (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT agent_artifact_origin_check CHECK (origin IN (
    'REAL_INTERNAL_EXECUTION', 'MODEL_ACCEPTED', 'DETERMINISTIC_FALLBACK', 'STUB_TEST', 'EXTERNAL_NOT_AUTHORIZED'
  ))
);

CREATE TABLE public.agent_handoff_requests (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  step_key text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL,
  owner_id uuid,
  evidence jsonb NOT NULL DEFAULT '{}',
  created_by uuid NOT NULL,
  resolved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.agent_workflow_runs (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT agent_handoff_status_check CHECK (status IN ('OPEN', 'RESOLVED'))
);

CREATE TABLE public.agent_approval_bindings (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  step_id uuid NOT NULL,
  digest text NOT NULL,
  decision text NOT NULL,
  reviewer_id uuid,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, digest, decision),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.agent_workflow_runs (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, step_id) REFERENCES public.agent_workflow_steps (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT agent_approval_decision_check CHECK (decision IN ('PENDING', 'APPROVED', 'REJECTED'))
);

CREATE TABLE public.agent_execution_policies (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  enabled_agents jsonb NOT NULL,
  max_steps integer NOT NULL,
  max_model_calls integer NOT NULL,
  time_zone text NOT NULL,
  external_send_enabled boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id),
  CONSTRAINT agent_policy_external_check CHECK (external_send_enabled = false),
  CONSTRAINT agent_policy_budget_check CHECK (max_steps BETWEEN 1 AND 16 AND max_model_calls BETWEEN 0 AND 20)
);

CREATE TABLE public.agent_usage_reservations (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  step_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, run_id, step_key),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.agent_workflow_runs (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.agent_execution_events (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  action text NOT NULL,
  detail text NOT NULL,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.agent_workflow_runs (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.agent_incidents (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  code text NOT NULL,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.agent_workflow_runs (tenant_id, id) ON DELETE CASCADE
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.agent_workflow_definitions, public.agent_workflow_versions, public.agent_workflow_runs,
  public.agent_workflow_steps, public.agent_context_artifacts, public.agent_handoff_requests,
  public.agent_approval_bindings, public.agent_execution_policies, public.agent_usage_reservations,
  public.agent_execution_events, public.agent_incidents
TO salesos_app, salesos_worker;

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'agent_workflow_definitions', 'agent_workflow_versions', 'agent_workflow_runs', 'agent_workflow_steps',
    'agent_context_artifacts', 'agent_handoff_requests', 'agent_approval_bindings', 'agent_execution_policies',
    'agent_usage_reservations', 'agent_execution_events', 'agent_incidents'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format('CREATE POLICY tenant_isolation ON public.%I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', name);
  END LOOP;
END $$;

INSERT INTO public.role_permissions (tenant_id, role_id, permission)
SELECT r.tenant_id, r.id, p.permission
FROM public.roles r
CROSS JOIN (VALUES
  ('agents.execute'), ('agents.pause'), ('agents.cancel'), ('agents.retry'),
  ('agents.workflows.create'), ('agents.workflows.manage'), ('agents.approvals.review'),
  ('agents.handoffs.manage'), ('agents.traces.read'), ('agents.usage.read'),
  ('agents.policies.manage'), ('agents.incidents.read')
) AS p(permission)
WHERE r.name IN ('OWNER', 'ADMIN', 'Owner', 'Admin')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (tenant_id, role_id, permission)
SELECT r.tenant_id, r.id, p.permission
FROM public.roles r
CROSS JOIN (VALUES
  ('agents.read'), ('agents.approvals.review'), ('agents.traces.read')
) AS p(permission)
WHERE r.name = 'Reviewer'
ON CONFLICT DO NOTHING;
