-- Sprint 13.1 report schedules. Forward-only. Does not edit 20261130220000_analytics.
-- Recovery: drop the new columns, indexes, and list_due_analytics_schedules.

ALTER TABLE public.analytics_report_schedules
  ADD COLUMN status text NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN time_zone text NOT NULL DEFAULT 'UTC',
  ADD COLUMN version_number integer NOT NULL DEFAULT 1,
  ADD COLUMN local_hour integer NOT NULL DEFAULT 8,
  ADD COLUMN weekday integer,
  ADD COLUMN month_day integer,
  ADD COLUMN last_due_at timestamptz,
  ADD COLUMN last_success_at timestamptz,
  ADD COLUMN failure_count integer NOT NULL DEFAULT 0,
  ADD COLUMN last_error text,
  ADD COLUMN export_requested boolean NOT NULL DEFAULT false,
  ADD COLUMN lease_until timestamptz,
  ADD COLUMN lease_version integer NOT NULL DEFAULT 0,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.analytics_report_schedules
  ADD CONSTRAINT analytics_schedule_status_check CHECK (status IN ('ACTIVE', 'PAUSED', 'DISABLED', 'ARCHIVED')),
  ADD CONSTRAINT analytics_schedule_hour_check CHECK (local_hour BETWEEN 0 AND 23),
  ADD CONSTRAINT analytics_schedule_weekday_check CHECK (weekday IS NULL OR weekday BETWEEN 0 AND 6),
  ADD CONSTRAINT analytics_schedule_month_day_check CHECK (month_day IS NULL OR month_day BETWEEN 1 AND 31),
  ADD CONSTRAINT analytics_schedule_failure_check CHECK (failure_count >= 0);

ALTER TABLE public.analytics_report_runs
  ADD COLUMN schedule_id uuid,
  ADD COLUMN due_at timestamptz,
  ADD COLUMN error_code text,
  ADD COLUMN manual_key text;

CREATE UNIQUE INDEX analytics_report_runs_schedule_due
  ON public.analytics_report_runs (tenant_id, schedule_id, due_at)
  WHERE schedule_id IS NOT NULL AND due_at IS NOT NULL;

CREATE UNIQUE INDEX analytics_report_runs_manual_key
  ON public.analytics_report_runs (tenant_id, manual_key)
  WHERE manual_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.list_due_analytics_schedules()
RETURNS TABLE (tenant_id uuid, schedule_id uuid, created_by uuid, next_run_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT tenant_id, id, created_by, next_run_at
  FROM public.analytics_report_schedules
  WHERE status = 'ACTIVE'
    AND next_run_at <= now()
    AND (lease_until IS NULL OR lease_until < now());
$$;

ALTER FUNCTION public.list_due_analytics_schedules() OWNER TO salesos_directory;
REVOKE ALL ON FUNCTION public.list_due_analytics_schedules() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_due_analytics_schedules() TO salesos_worker;
