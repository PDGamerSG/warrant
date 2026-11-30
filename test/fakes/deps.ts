import type { IssuePlan } from '../../src/jira/preflight';
import { FakeJira } from './fake-jira';
import { MemoryStore } from './memory-store';

export const PLAN: IssuePlan = {
  projectId: '10000',
  projectKey: 'KAN',
  projectName: 'AEB Validation',
  issueTypeId: '10002',
  issueTypeName: 'Task',
  labels: true,
  requiredFields: ['Project', 'Issue type', 'Summary', 'Reporter'],
};

export function fakeDeps() {
  const store = new MemoryStore();
  const jira = new FakeJira();
  let now = Date.parse('2026-12-01T09:00:00Z');
  let ids = 0;
  return {
    store,
    jira,
    deps: { store, jira, nowMs: () => now, newId: () => `op-${++ids}`, actor: 'reviewer-1' },
    advance: (ms: number) => (now += ms),
  };
}
