-- Allow a separate reviewer to revoke a pending workflow approval.
-- Recovery: restore the previous decision check. Do not edit 20261130180000_agent_workflows.

ALTER TABLE public.agent_approval_bindings DROP CONSTRAINT agent_approval_decision_check;
ALTER TABLE public.agent_approval_bindings
  ADD CONSTRAINT agent_approval_decision_check CHECK (decision IN ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED'));
