import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('workflow external action boundary', () => {
  it('does not call a send or provider write from the workflow engine', () => {
    const combined = ['workflow-work.ts', 'workflow-perform.ts'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n');
    for (const banned of ['sendDraft(', 'sendWithGmail', 'sendWithGraph', 'createExternalEvent(', 'fetch(', 'http.request', 'child_process']) {
      expect(combined).not.toContain(banned);
    }
    expect(combined).toContain('BLOCKED_BY_POLICY');
  });
});
