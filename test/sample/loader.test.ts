import { describe, expect, it } from 'vitest';
import { loadSample } from '../../src/sample/loader';
import { PLAN, fakeDeps } from '../fakes/deps';

describe('sample loader', () => {
  it('creates two update issues, each with an app-recorded ID, and stores their revisions', async () => {
    const { deps, jira, store } = fakeDeps();
    const outcomes = await loadSample(deps, PLAN);
    expect(outcomes).toEqual([
      { updateId: 'U-101', state: 'loaded', issueKey: 'KAN-1' },
      { updateId: 'U-102', state: 'loaded', issueKey: 'KAN-2' },
    ]);

    const issue = jira.byKey('KAN-2');
    expect(issue.fields).toMatchObject({
      project: { id: '10000' },
      issuetype: { id: '10002' },
      summary: 'U-102 · AEB brake threshold 1.2 s to 1.1 s',
      labels: ['warrant', 'warrant-update'],
    });
    expect(issue.properties['warrant-update']).toEqual({ updateId: 'U-102' });

    expect(await store.getUpdate('U-101')).toMatchObject({ issueKey: 'KAN-1', currentRevision: 1 });
    expect(await store.getUpdate('U-102')).toMatchObject({ issueKey: 'KAN-2', currentRevision: 2 });
    expect((await store.getRevision('U-102', 1))?.parameters['aeb.ttc_brake_s']).toBe(1.15);
    expect((await store.getRevision('U-102', 2))?.parameters['aeb.ttc_brake_s']).toBe(1.1);
    expect((await store.getRevision('U-101', 1))?.components['ivi-app']).toBe('9.1.0');
  });

  it('loading again creates nothing', async () => {
    const { deps, jira } = fakeDeps();
    await loadSample(deps, PLAN);
    const again = await loadSample(deps, PLAN);
    expect(again.map((o) => o.state)).toEqual(['already-loaded', 'already-loaded']);
    expect(jira.issues).toHaveLength(2);
  });

  it('a lost response leaves the update pending, and Retry finishes it without a duplicate issue', async () => {
    const { deps, jira, store } = fakeDeps();
    jira.loseNextResponse = true;
    const first = await loadSample(deps, PLAN);
    expect(first).toEqual([
      { updateId: 'U-101', state: 'pending-resolution' },
      { updateId: 'U-102', state: 'loaded', issueKey: 'KAN-2' },
    ]);
    expect(await store.getUpdate('U-101')).toBeNull();

    const retry = await loadSample(deps, PLAN);
    expect(retry[0]).toEqual({ updateId: 'U-101', state: 'loaded', issueKey: 'KAN-1' });
    expect(jira.issues).toHaveLength(2);
  });

  it('leaves labels out when the project has no labels field', async () => {
    const { deps, jira } = fakeDeps();
    await loadSample(deps, { ...PLAN, labels: false });
    expect(jira.byKey('KAN-1').fields).not.toHaveProperty('labels');
  });
});
