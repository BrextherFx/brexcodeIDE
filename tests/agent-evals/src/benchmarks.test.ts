import { describe, expect, it } from 'vitest';

export interface AgentEvalTask {
  id: string;
  category: 'search' | 'bugfix' | 'api' | 'ui' | 'test' | 'refactor';
  prompt: string;
  requiredVerification: string;
}

export const BENCHMARK_TASKS: AgentEvalTask[] = [
  { id: 'eval-find-fn', category: 'search', prompt: 'Locate the authentication verification handler.', requiredVerification: 'symbol_citation' },
  { id: 'eval-fix-ts', category: 'bugfix', prompt: 'Fix the off-by-one bug in pagination.ts.', requiredVerification: 'vitest' },
  { id: 'eval-add-endpoint', category: 'api', prompt: 'Add GET /healthz returning uptime.', requiredVerification: 'integration_test' },
  { id: 'eval-react-comp', category: 'ui', prompt: 'Create a reusable StatusBadge React component.', requiredVerification: 'tsc' },
  { id: 'eval-fix-test', category: 'test', prompt: 'Diagnose and repair the failing unit test.', requiredVerification: 'vitest' },
  { id: 'eval-refactor', category: 'refactor', prompt: 'Extract token validation across auth and middleware.', requiredVerification: 'tsc && vitest' },
];

describe('Agent benchmark suite catalog', () => {
  it('defines deterministic benchmark tasks with verification requirements', () => {
    expect(BENCHMARK_TASKS.length).toBeGreaterThanOrEqual(6);
    for (const task of BENCHMARK_TASKS) {
      expect(task.requiredVerification.length).toBeGreaterThan(0);
    }
  });
});
