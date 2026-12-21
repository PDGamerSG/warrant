import { describe, expect, it } from 'vitest';
import { SAMPLE_PACE, paceOf, setPace } from '../../src/approvals/pace';
import { exampleApproval } from '../../src/approvals/example';
import { createApproval } from '../../src/approvals/setup';
import { loadSample } from '../../src/sample/loader';
import { startOver } from '../../src/updates/reset';
import { PLAN, fakeDeps } from '../fakes/deps';

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  return f;
}

describe("a team's own pace on the track", () => {
  it('is an example for the sample, and unknown for an approval of your own until someone sets it', async () => {
    const f = await loaded();
    expect(await paceOf(f.store, 'sample-approval')).toEqual({ ...SAMPLE_PACE, example: true });
    const made = await createApproval(f.deps, PLAN, exampleApproval(), '2026-12-21', null);
    if (!made.ok) throw new Error('not created');
    expect(await paceOf(f.store, made.approvalId)).toBeNull();
    expect(await setPace(f.deps, made.approvalId, { runsPerDay: 12, daysAfter: 0 })).toEqual({ ok: true });
    expect(await paceOf(f.store, made.approvalId)).toEqual({ runsPerDay: 12, daysAfter: 0, example: false });
    expect(await paceOf(f.store, 'sample-approval')).toMatchObject({ example: true });
  });

  it('can be changed, and the history says to what', async () => {
    const f = await loaded();
    await setPace(f.deps, 'sample-approval', { runsPerDay: 8, daysAfter: 10 });
    await setPace(f.deps, 'sample-approval', { runsPerDay: '9', daysAfter: '3' });
    expect(await paceOf(f.store, 'sample-approval')).toEqual({ runsPerDay: 9, daysAfter: 3, example: false });
    expect(f.store.auditLog.at(-1)).toMatchObject({ action: 'pace-set', subject: 'sample-approval', detail: { runsPerDay: 9, daysAfter: 3 } });
  });

  it('refuses numbers that make no sense', async () => {
    const f = await loaded();
    for (const runsPerDay of [0, -1, 2.5, 501, '', 'many', null]) {
      expect(await setPace(f.deps, 'sample-approval', { runsPerDay, daysAfter: 0 })).toEqual({ ok: false, error: 'Runs in a day: give a whole number from 1 to 500.' });
    }
    for (const daysAfter of [-1, 1.5, 251, '', 'soon']) {
      expect(await setPace(f.deps, 'sample-approval', { runsPerDay: 6, daysAfter })).toEqual({ ok: false, error: 'Working days after the last run: give a whole number from 0 to 250.' });
    }
    expect(await paceOf(f.store, 'sample-approval')).toMatchObject({ example: true });
  });

  it('is changed only by someone who may change the approval', async () => {
    const f = await loaded();
    f.jira.readOnly.add((await f.store.getUpdate('U-101'))!.issueId);
    expect(await setPace(f.deps, 'sample-approval', { runsPerDay: 6, daysAfter: 0 })).toMatchObject({ ok: false, error: expect.stringContaining('U-101') as string });
  });

  it('goes when the sample is started over', async () => {
    const f = await loaded();
    await setPace(f.deps, 'sample-approval', { runsPerDay: 8, daysAfter: 10 });
    await startOver(f.deps);
    expect(await paceOf(f.store, 'sample-approval')).toMatchObject({ example: true });
  });
});
