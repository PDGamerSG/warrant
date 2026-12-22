import { describe, expect, it, vi } from 'vitest';
import { saveAssessment } from '../../src/records/assessment';
import { loadSample } from '../../src/sample/loader';
import { confirmTasks } from '../../src/tasks/confirm';
import { issueSummary } from '../../src/view/issue-summary';
import { PLAN, fakeDeps } from '../fakes/deps';

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  await confirmTasks(f.deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: ['stat-ro-60'] });
  return { ...f, update: (await f.store.getUpdate('U-102'))!, task: (await f.store.listTasks('U-102'))[0]! };
}

describe('the Warrant panel on an issue', () => {
  it('summarizes the update on its own issue', async () => {
    const f = await loaded();
    expect(await issueSummary(f.store, f.update.issueId)).toEqual({
      kind: 'update',
      updateId: 'U-102',
      revision: 2,
      headline: '5 of 10 tests still count: drive 9 new runs, not 20',
      supported: 5,
      total: 10,
      newRunsNeeded: 9,
      open: expect.arrayContaining([{ caseId: 'stat-ro-60', caseLabel: 'Stationary car, 60 km/h, driver only', state: 'needs-evidence', stateLabel: 'Needs new runs' }]),
      assessment: 'No assessment saved yet.',
      assessmentId: null,
      signed: null,
      openPoints: [],
      assessmentStatus: null,
    });
  });

  it('reports the latest assessment', async () => {
    const f = await loaded();
    await saveAssessment(f.deps, {
      updateId: 'U-102',
      revision: 2,
      evidence: 0,
      assumptions: 'sample-3',
      answers: {
        otherSystems: 'None beyond AEB.',
        changesFunctions: 'no',
        changesApprovalParameter: 'no',
        changesInformationPackage: 'no',
        rxswinAfter: 'R152-SAMPLE-0001',
        affectsType: 'no',
        approvalSought: 'no',
        rationale: 'Inside the approved range.',
        authorityStatus: 'not-notified',
        authorityReference: '',
      },
    });
    expect(await issueSummary(f.store, f.update.issueId)).toMatchObject({
      assessment: 'U-102-A1: Matches the current revision and evidence.',
    });
  });

  it('does not go through every update for a work item it does not know, or for a re-test task', async () => {
    const f = await loaded();
    const [updates, tasks] = [vi.spyOn(f.store, 'listUpdates'), vi.spyOn(f.store, 'listTasks')];
    expect(await issueSummary(f.store, '999')).toBeNull();
    expect(await issueSummary(f.store, f.task.issueId)).toMatchObject({ kind: 'task', updateId: 'U-102' });
    expect([updates.mock.calls.length, tasks.mock.calls.length]).toEqual([0, 0]);
  });

  it('shows what a re-test task is for and the state of its test', async () => {
    const f = await loaded();
    expect(await issueSummary(f.store, f.task.issueId)).toEqual({
      kind: 'task',
      updateId: 'U-102',
      updateIssueKey: 'KAN-2',
      revision: 2,
      targetRevision: 2,
      caseId: 'stat-ro-60',
      caseLabel: 'Stationary car, 60 km/h, driver only',
      state: 'needs-evidence',
      stateLabel: 'Needs new runs',
      why: 'Only one passing run matches the new build; R152 6.10 needs two.',
      build: f.task.target.buildId,
      stillNeeded: true,
    });
  });

  it('has nothing to say about other issues', async () => {
    const f = await loaded();
    expect(await issueSummary(f.store, '999')).toBeNull();
  });
});
