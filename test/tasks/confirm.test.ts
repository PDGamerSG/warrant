import { describe, expect, it } from 'vitest';
import { OPERATION_PROPERTY } from '../../src/jira/port';
import { loadSample } from '../../src/sample/loader';
import { confirmTasks, type TaskOutcome } from '../../src/tasks/confirm';
import { saveRevision } from '../../src/updates/revisions';
import { PLAN, fakeDeps } from '../fakes/deps';

const U102_NEEDS = ['stat-ro-60', 'mov-mm-30', 'mov-mm-60', 'mov-ro-30', 'mov-ro-60'];
const STATIONARY_CARRIED = ['stat-mm-20', 'stat-mm-40', 'stat-mm-60', 'stat-ro-20', 'stat-ro-42'];
const ALL = [...STATIONARY_CARRIED, ...U102_NEEDS];

const byOutcome = (outcomes: TaskOutcome[]) =>
  outcomes.reduce<Record<string, string[]>>((acc, o) => ({ ...acc, [o.outcome]: [...(acc[o.outcome] ?? []), o.caseId] }), {});

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  return f;
}

describe('re-test tasks on confirmation', () => {
  it('creates one task per confirmed case, targeting the revision, build, variant and test plan', async () => {
    const { deps, jira, store } = await loaded();
    const result = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: U102_NEEDS });
    expect(result.ok && byOutcome(result.outcomes)).toEqual({ created: U102_NEEDS });
    expect(jira.issues).toHaveLength(7);

    const task = (await store.listTasks('U-102')).find((t) => t.caseId === 'stat-ro-60')!;
    expect(task).toMatchObject({
      state: 'open',
      target: { revision: 2, vehicleVariant: 'Sample hatchback, 1.5 L, LHD', testPlanRevision: 'TP-AEB-03' },
    });
    const issue = jira.byKey(task.issueKey);
    expect(issue.fields).toMatchObject({
      summary: 'U-102 re-test: Stationary car, 60 km/h, running order',
      labels: ['warrant', 'warrant-retest'],
    });
    expect(issue.properties['warrant-task']).toEqual({ updateId: 'U-102', caseId: 'stat-ro-60' });
    expect(issue.properties[OPERATION_PROPERTY]).toEqual({ operationId: task.id });
  });

  it('says in the task how many runs close the case', async () => {
    const { deps, jira, store } = await loaded();
    await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: ['stat-ro-60', 'mov-mm-30'] });
    const description = async (caseId: string) => {
      const task = (await store.listTasks('U-102')).find((t) => t.caseId === caseId)!;
      return JSON.stringify(jira.byKey(task.issueKey).fields.description);
    };
    expect(await description('stat-ro-60')).toContain('One more passing run on this build');
    expect(await description('mov-mm-30')).toContain('Two passing runs on this build');
  });

  it('creates tasks only for the cases the reviewer confirmed', async () => {
    const { deps, store } = await loaded();
    await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: ['mov-mm-30', 'mov-ro-30'] });
    expect((await store.listTasks('U-102')).map((t) => t.caseId).sort()).toEqual(['mov-mm-30', 'mov-ro-30']);
  });

  it('refuses a case that does not need evidence in this revision', async () => {
    const { deps, jira } = await loaded();
    const result = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: ['stat-mm-60'] });
    expect(result).toEqual({ ok: false, error: 'stat-mm-60 does not need evidence in U-102 revision 2.' });
    expect(jira.issues).toHaveLength(2);
  });

  it('refuses a confirmation made on a revision that is no longer current', async () => {
    const { deps, jira } = await loaded();
    await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    const result = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: U102_NEEDS });
    expect(result).toMatchObject({ ok: false, stale: true });
    expect(jira.issues).toHaveLength(2);
  });

  it('confirming the same revision again changes nothing', async () => {
    const { deps, jira } = await loaded();
    await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: U102_NEEDS });
    const again = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: U102_NEEDS });
    expect(again.ok && byOutcome(again.outcomes)).toEqual({ unchanged: U102_NEEDS });
    expect(jira.issues).toHaveLength(7);
    expect(jira.issues.every((i) => i.comments.length === 0)).toBe(true);
  });

  it('judge path: at 0.9 s the five open tasks get the new target and five are added, none duplicated', async () => {
    const { deps, jira, store } = await loaded();
    await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: U102_NEEDS });
    await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });

    const result = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 3, caseIds: ALL });
    expect(result.ok && byOutcome(result.outcomes)).toEqual({ created: STATIONARY_CARRIED, retargeted: U102_NEEDS });
    expect(jira.issues).toHaveLength(12);

    const tasks = await store.listTasks('U-102');
    expect(tasks).toHaveLength(10);
    expect(tasks.every((t) => t.target.revision === 3)).toBe(true);
    const moved = jira.byKey(tasks.find((t) => t.caseId === 'mov-mm-30')!.issueKey);
    expect(moved.comments).toHaveLength(1);
    expect(moved.comments[0]).toContain('target updated to U-102 revision 3');
  });

  it('a task a later revision no longer needs is marked, commented and kept; it reopens when needed again', async () => {
    const { deps, jira, store } = await loaded();
    await saveRevision(deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 3, caseIds: ALL });
    await saveRevision(deps, { updateId: 'U-102', baseRevision: 3, edits: { 'aeb.ttc_brake_s': 1.1 } });

    const back = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 4, caseIds: U102_NEEDS });
    expect(back.ok && byOutcome(back.outcomes)).toEqual({ 'no-longer-needed': STATIONARY_CARRIED, retargeted: U102_NEEDS });
    const parked = (await store.listTasks('U-102')).find((t) => t.caseId === 'stat-mm-40')!;
    expect(parked.state).toBe('no-longer-needed');
    expect(jira.byKey(parked.issueKey).comments.at(-1)).toContain('no longer needed for U-102 revision 4');
    expect(jira.issues).toHaveLength(12);

    await saveRevision(deps, { updateId: 'U-102', baseRevision: 4, edits: { 'aeb.ttc_brake_s': 0.9 } });
    const again = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 5, caseIds: ALL });
    expect(again.ok && byOutcome(again.outcomes)).toEqual({ reopened: STATIONARY_CARRIED, retargeted: U102_NEEDS });
    expect(jira.issues).toHaveLength(12);
  });

  it('lost Jira response on one task: that case waits for resolution, Retry finds the issue and creates nothing', async () => {
    const { deps, jira, store } = await loaded();
    jira.loseNextResponse = true;
    const first = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: U102_NEEDS });
    expect(first.ok && first.outcomes[0]).toEqual({ caseId: 'stat-ro-60', outcome: 'pending-resolution' });
    expect(jira.issues).toHaveLength(7);

    const retry = await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: U102_NEEDS });
    expect(retry.ok && retry.outcomes[0]).toMatchObject({ caseId: 'stat-ro-60', outcome: 'created' });
    expect(jira.issues).toHaveLength(7);
    expect(await store.listTasks('U-102')).toHaveLength(5);
  });

  it('records the confirmation in the audit log', async () => {
    const { deps, store } = await loaded();
    await confirmTasks(deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: U102_NEEDS });
    expect(store.auditLog.at(-1)).toMatchObject({ actor: 'reviewer-1', action: 'tasks-confirmed', subject: 'U-102' });
  });
});
