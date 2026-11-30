import { describe, expect, it } from 'vitest';
import { createIssueOnce, SETTLE_MS, type CreateOnceDeps } from '../../src/jira/create-once';
import { JiraError, OPERATION_PROPERTY } from '../../src/jira/port';
import { FakeJira } from '../fakes/fake-jira';
import { MemoryStore } from '../fakes/memory-store';

function setup() {
  const store = new MemoryStore();
  const jira = new FakeJira();
  let now = 1_000_000;
  let ids = 0;
  const deps: CreateOnceDeps = { store, jira, nowMs: () => now, newId: () => `op-${++ids}` };
  const request = {
    subject: 'task:U-102:stat-ro-60',
    projectId: '10000',
    body: () => ({ fields: { summary: 'Re-test' }, properties: [] }),
  };
  return { store, jira, deps, request, advance: (ms: number) => (now += ms) };
}

describe('createIssueOnce', () => {
  it('creates the issue with a creation marker naming the operation', async () => {
    const { jira, deps, request, store } = setup();
    const outcome = await createIssueOnce(deps, request);
    expect(outcome).toEqual({ state: 'created', operationId: 'op-1', issue: { id: '20001', key: 'KAN-1' }, reused: false });
    expect(jira.byKey('KAN-1').properties[OPERATION_PROPERTY]).toEqual({ operationId: 'op-1' });
    expect(store.operations.get('op-1')).toMatchObject({ state: 'created', issueKey: 'KAN-1' });
  });

  it('returns the existing issue on a second call without calling Jira again', async () => {
    const { jira, deps, request } = setup();
    await createIssueOnce(deps, request);
    const again = await createIssueOnce(deps, request);
    expect(again).toMatchObject({ state: 'created', issue: { key: 'KAN-1' }, reused: true });
    expect(jira.createCalls).toBe(1);
  });

  it('lost Jira response: the retry finds the marker and creates nothing', async () => {
    const { jira, deps, request } = setup();
    jira.loseNextResponse = true;
    const first = await createIssueOnce(deps, request);
    expect(first).toEqual({ state: 'pending-resolution', operationId: 'op-1' });

    const retry = await createIssueOnce(deps, request);
    expect(retry).toMatchObject({ state: 'created', issue: { key: 'KAN-1' }, reused: true });
    expect(jira.createCalls).toBe(1);
    expect(jira.issues).toHaveLength(1);
  });

  it('stays pending resolution while the marker search cannot yet rule out an earlier create', async () => {
    const { jira, deps, request, advance } = setup();
    jira.lagIndex = true;
    jira.loseNextResponse = true;
    await createIssueOnce(deps, request);
    advance(SETTLE_MS - 1);
    const retry = await createIssueOnce(deps, request);
    expect(retry).toEqual({ state: 'pending-resolution', operationId: 'op-1' });
    expect(jira.createCalls).toBe(1);

    jira.indexAll();
    const later = await createIssueOnce(deps, request);
    expect(later).toMatchObject({ state: 'created', issue: { key: 'KAN-1' } });
    expect(jira.issues).toHaveLength(1);
  });

  it('creates again under the same operation once the search has settled and found nothing', async () => {
    const { jira, deps, request, advance } = setup();
    jira.rejectNext = new JiraError('Service unavailable', 503, true);
    await createIssueOnce(deps, request);
    advance(SETTLE_MS);
    const retry = await createIssueOnce(deps, request);
    expect(retry).toMatchObject({ state: 'created', operationId: 'op-1', issue: { key: 'KAN-1' }, reused: false });
    expect(jira.byKey('KAN-1').properties[OPERATION_PROPERTY]).toEqual({ operationId: 'op-1' });
  });

  it('a second caller during an in-flight create waits instead of creating', async () => {
    const { store, jira, deps, request } = setup();
    await store.claimOperation(request.subject, 'op-other', 1_000_000);
    const outcome = await createIssueOnce(deps, request);
    expect(outcome).toEqual({ state: 'pending-resolution', operationId: 'op-other' });
    expect(jira.createCalls).toBe(0);
  });

  it('a definite rejection is reported and the next attempt creates without waiting', async () => {
    const { jira, deps, request, store } = setup();
    jira.rejectNext = new JiraError('Field labels cannot be set', 400, false);
    await expect(createIssueOnce(deps, request)).rejects.toThrow('Field labels cannot be set');
    expect(store.operations.get('op-1')?.state).toBe('failed');

    const retry = await createIssueOnce(deps, request);
    expect(retry).toMatchObject({ state: 'created', issue: { key: 'KAN-1' } });
  });
});
