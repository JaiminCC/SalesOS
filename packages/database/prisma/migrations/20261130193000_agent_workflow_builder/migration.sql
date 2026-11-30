-- Sprint 12.1 workflow drafts, provenance, and step leases.
-- Recovery: drop the added columns. Do not edit 20261130180000_agent_workflows.

ALTER TABLE public.agent_workflow_definitions
  ADD COLUMN revision integer NOT NULL DEFAULT 1,
  ADD COLUMN max_steps integer NOT NULL DEFAULT 16,
  ADD CONSTRAINT agent_workflow_definitions_max_steps_check CHECK (max_steps BETWEEN 1 AND 16);

ALTER TABLE public.agent_workflow_steps
  ADD COLUMN lease_until timestamptz,
  ADD COLUMN lease_owner uuid;

ALTER TABLE public.agent_context_artifacts
  ADD COLUMN provenance text NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN domain_type text,
  ADD COLUMN domain_id uuid,
  ADD COLUMN validation_status text NOT NULL DEFAULT 'VALID',
  ADD COLUMN access_class text NOT NULL DEFAULT 'TENANT';

ALTER TABLE public.agent_approval_bindings
  ADD COLUMN expires_at timestamptz;
