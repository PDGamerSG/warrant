import { describe, expect, it } from 'vitest';
import { importRuns } from '../../src/evidence/import';
import { exampleFailedRow } from '../../src/evidence/run-row';
import { SAMPLE_APPROVAL, SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { confirmTasks } from '../../src/tasks/confirm';
import { openUpdate } from '../../src/updates/access';
import { startOver } from '../../src/updates/reset';
import { loadReview } from '../../src/updates/review';
import { saveRevision } from '../../src/updates/revisions';
import { PLAN, fakeDeps } from '../fakes/deps';

async function used() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  await confirmTasks(f.deps, PLAN, { updateId: 'U-102', revision: 2, caseIds: ['stat-ro-60'] });
  const review = (await loadReview(f.store, 'U-102'))!;
  await importRuns(
    f.deps,
    SAMPLE_CATALOG,
    exampleFailedRow({
      buildId: review.revision.buildId,
      date: '2026-12-01',
      vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
      testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
    }),
  );
  const ids = async () => Promise.all(['U-101', 'U-102'].map(async (u) => (await f.store.getUpdate(u))!.issueId));
  return { ...f, ids: await ids() };
}

describe('starting over', () => {
  it('clears what Warrant stored, keeps the Jira issues and lets the sample load again', async () => {
    const f = await used();
    expect(await startOver(f.deps)).toEqual({ ok: true, keptIssues: ['KAN-1', 'KAN-2'] });
    expect(await f.store.listUpdates()).toEqual([]);
    expect(await f.store.listRuns('sample-approval')).toEqual([]);
    expect(f.jira.issues).toHaveLength(3);
    const again = await loadSample(f.deps, PLAN);
    expect(again.map((o) => o.state)).toEqual(['loaded', 'loaded']);
    expect((await loadReview(f.store, 'U-102'))!.result.counts['on-hold']).toBe(0);
    expect(f.jira.issues).toHaveLength(5);
  });

  it('works when the issues were deleted in Jira', async () => {
    const f = await used();
    for (const id of f.ids) f.jira.deleted.add(id);
    expect(await openUpdate(f.deps, 'U-102')).toEqual({
      ok: false,
      deleted: true,
      error: 'KAN-2, the Jira issue behind U-102, was deleted. Start over to load the sample again.',
    });
    expect(await startOver(f.deps)).toMatchObject({ ok: true });
  });

  it('is refused to someone who cannot edit every update', async () => {
    const f = await used();
    f.jira.readOnly.add(f.ids[0]!);
    expect(await startOver(f.deps)).toEqual({ ok: false, error: 'Only someone who can edit every update can start over. You cannot edit U-101.' });
    expect(await f.store.listUpdates()).toHaveLength(2);
  });

  it('tells a person without access from a deleted issue', async () => {
    const f = await used();
    f.jira.hidden.add(f.ids[1]!);
    expect(await openUpdate(f.deps, 'U-102')).toEqual({ ok: false, error: 'You cannot open the Jira issue behind U-102. Ask for access to its space.' });
    expect(await startOver(f.deps)).toMatchObject({ ok: false });
  });
});

describe('a re-test task deleted in Jira', () => {
  it('is replaced when the case is confirmed again', async () => {
    const f = await used();
    const [task] = await f.store.listTasks('U-102');
    f.jira.deleted.add(task!.issueId);
    await saveRevision(f.deps, { updateId: 'U-102', baseRevision: 2, edits: { 'aeb.ttc_brake_s': 0.9 } });
    const done = await confirmTasks(f.deps, PLAN, { updateId: 'U-102', revision: 3, caseIds: ['stat-ro-60'] });
    expect(done).toMatchObject({ ok: true, outcomes: [{ caseId: 'stat-ro-60', outcome: 'created', issueKey: 'KAN-4' }] });
    expect((await f.store.listTasks('U-102'))[0]).toMatchObject({ issueKey: 'KAN-4', state: 'open' });
  });
});

describe('evidence for another update', () => {
  it('names the update a build belongs to, so its permissions apply', async () => {
    const { updateOfBuild } = await import('../../src/evidence/import');
    expect(updateOfBuild('U-102-b1003')).toBe('U-102');
    expect(updateOfBuild('sample-b0')).toBeNull();
  });
});
