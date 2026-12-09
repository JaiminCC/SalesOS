-- Sprint 13 analytics, opportunities, and report artifacts.
-- Recovery: drop the tables added below. Do not edit earlier migrations.

CREATE TABLE public.analytics_metric_definitions (
  metric_key text PRIMARY KEY,
  version integer NOT NULL,
  display_name text NOT NULL,
  unit text NOT NULL,
  permission text NOT NULL,
  source_table text NOT NULL
);

CREATE TABLE public.analytics_aggregation_runs (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  mode text NOT NULL,
  status text NOT NULL,
  lease_until timestamptz,
  lease_version integer NOT NULL DEFAULT 0,
  bucket_start timestamptz NOT NULL,
  time_zone text NOT NULL,
  definition_version integer NOT NULL,
  included_count integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT analytics_run_status_check CHECK (status IN ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'))
);

CREATE TABLE public.analytics_aggregation_checkpoints (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  source_name text NOT NULL,
  cursor_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, run_id, source_name),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.analytics_aggregation_runs (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.analytics_daily_snapshots (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  bucket_start timestamptz NOT NULL,
  time_zone text NOT NULL,
  definition_version integer NOT NULL,
  payload jsonb NOT NULL,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, bucket_start, definition_version)
);

CREATE TABLE public.analytics_saved_reports (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  state text NOT NULL DEFAULT 'ACTIVE',
  revision integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT analytics_report_state_check CHECK (state IN ('ACTIVE', 'ARCHIVED'))
);

CREATE TABLE public.analytics_report_versions (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL,
  version_number integer NOT NULL,
  definition jsonb NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, report_id, version_number),
  FOREIGN KEY (tenant_id, report_id) REFERENCES public.analytics_saved_reports (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.analytics_report_runs (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL,
  version_number integer NOT NULL,
  status text NOT NULL,
  result jsonb NOT NULL DEFAULT '{}',
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, report_id) REFERENCES public.analytics_saved_reports (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.analytics_report_schedules (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL,
  cadence text NOT NULL,
  next_run_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, report_id) REFERENCES public.analytics_saved_reports (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT analytics_schedule_cadence_check CHECK (cadence IN ('DAILY', 'WEEKLY', 'MONTHLY'))
);

CREATE TABLE public.analytics_export_jobs (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  report_id uuid,
  idempotency_key text NOT NULL,
  status text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE TABLE public.analytics_export_artifacts (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL,
  file_name text NOT NULL,
  body text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, job_id),
  FOREIGN KEY (tenant_id, job_id) REFERENCES public.analytics_export_jobs (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.analytics_data_quality_results (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  rule_key text NOT NULL,
  count integer NOT NULL,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE public.analytics_source_freshness (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  source_name text NOT NULL,
  observed_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, source_name)
);

CREATE TABLE public.analytics_operational_incidents (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  code text NOT NULL,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE public.sales_opportunities (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  account_id uuid,
  lead_id uuid,
  owner_user_id uuid,
  name text NOT NULL,
  stage text NOT NULL,
  currency char(3) NOT NULL,
  amount_minor integer NOT NULL,
  probability_bps integer NOT NULL DEFAULT 0,
  expected_close date,
  closed_on date,
  evidence_note text NOT NULL DEFAULT '',
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT sales_opportunity_stage_check CHECK (stage IN ('OPEN', 'QUALIFYING', 'MEETING', 'WON', 'LOST')),
  CONSTRAINT sales_opportunity_amount_check CHECK (amount_minor >= 0),
  CONSTRAINT sales_opportunity_probability_check CHECK (probability_bps BETWEEN 0 AND 10000)
);

CREATE TABLE public.sales_opportunity_stage_events (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL,
  from_stage text,
  to_stage text NOT NULL,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, opportunity_id) REFERENCES public.sales_opportunities (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.sales_opportunity_amount_history (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL,
  currency char(3) NOT NULL,
  amount_minor integer NOT NULL,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, opportunity_id) REFERENCES public.sales_opportunities (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE public.sales_attribution_links (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL,
  subject_type text NOT NULL,
  subject_id uuid NOT NULL,
  basis text NOT NULL,
  confirmed_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, opportunity_id) REFERENCES public.sales_opportunities (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT sales_attribution_basis_check CHECK (basis IN ('DIRECT_LINK', 'MANUAL'))
);

GRANT SELECT ON TABLE public.analytics_metric_definitions TO salesos_app, salesos_worker;
GRANT INSERT, UPDATE ON TABLE public.analytics_metric_definitions TO salesos_app, salesos_worker;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.analytics_aggregation_runs, public.analytics_aggregation_checkpoints, public.analytics_daily_snapshots,
  public.analytics_saved_reports, public.analytics_report_versions, public.analytics_report_runs, public.analytics_report_schedules,
  public.analytics_export_jobs, public.analytics_export_artifacts, public.analytics_data_quality_results,
  public.analytics_source_freshness, public.analytics_operational_incidents,
  public.sales_opportunities, public.sales_opportunity_stage_events, public.sales_opportunity_amount_history, public.sales_attribution_links
TO salesos_app, salesos_worker;

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'analytics_aggregation_runs', 'analytics_aggregation_checkpoints', 'analytics_daily_snapshots',
    'analytics_saved_reports', 'analytics_report_versions', 'analytics_report_runs', 'analytics_report_schedules',
    'analytics_export_jobs', 'analytics_export_artifacts', 'analytics_data_quality_results',
    'analytics_source_freshness', 'analytics_operational_incidents',
    'sales_opportunities', 'sales_opportunity_stage_events', 'sales_opportunity_amount_history', 'sales_attribution_links'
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
  ('analytics.overview.read'), ('analytics.funnel.read'), ('analytics.leads.read'), ('analytics.campaigns.read'),
  ('analytics.communications.read'), ('analytics.meetings.read'), ('analytics.agents.read'), ('analytics.usage.read'),
  ('analytics.revenue.read'), ('analytics.revenue.manage'), ('analytics.reports.read'), ('analytics.reports.manage'),
  ('analytics.reports.export'), ('analytics.data_quality.read'), ('analytics.operations.read')
) AS p(permission)
WHERE r.name IN ('OWNER', 'ADMIN', 'Owner', 'Admin')
ON CONFLICT DO NOTHING;
