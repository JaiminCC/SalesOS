export type Actor = { tenantId: string; userId: string };
export type WorkflowPause = 'before-claim' | 'after-claim' | 'during-step' | 'during-domain' | 'during-approval' | 'during-budget' | 'during-cancel' | 'during-model' | 'after-model' | 'after-step';

export class WorkflowError extends Error {
  constructor(readonly code: string, readonly status = 422) {
    super(code);
  }
}
