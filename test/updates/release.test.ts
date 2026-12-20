import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { createUpdate } from '../../src/updates/create';
import { assessRelease, checkRelease, releaseRisks, riskOfChange } from '../../src/updates/release';
import { loadReview } from '../../src/updates/review';
import { saveRevision } from '../../src/updates/revisions';
import { PLAN, fakeDeps } from '../fakes/deps';

describe('several updates in one release', () => {
  let f: ReturnType<typeof fakeDeps>;
  const add = async (title: string, edits: Record<string, number>, components: Record<string, string> = {}) => {
    const made = await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { title, edits, components, retryOf: null });
    if (!made.ok) throw new Error(made.error);
    return made.updateId;
  };
  const check = async (...ids: string[]) => {
    const r = await checkRelease(f.deps, ids);
    if (!r.ok) throw new Error(r.error);
    return r.release;
  };

  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
  });

  it('finds the tests that keep their evidence in each update alone, but not together', async () => {
    const warning = await add('Earlier warning', { 'aeb.warn_lead_s': 2.2 });
    const release = await check('U-102', warning);
    expect(release.parts).toMatchObject([
      { updateId: 'U-102', kept: 5, total: 10, runsNeeded: 9 },
      { updateId: 'U-103', kept: 10, total: 10, runsNeeded: 0 },
    ]);
    expect(release.conflicts).toEqual([]);
    expect(release.together).toMatchObject({ kept: 0, total: 10, runsNeeded: 20 });
    expect(release.together!.changes).toEqual(['Brake threshold: 1.2 s to 1.1 s', 'Warning lead time: 2 s to 2.2 s']);
    expect(release.together!.lost).toHaveLength(5);
    expect(release.together!.lost[0]).toMatchObject({ caseId: 'stat-mm-20', why: 'More than one braking value differs from the tested ones; assumptions never combine.' });
  });

  it('says that nothing is lost where the updates do not touch each other', async () => {
    const release = await check('U-101', 'U-102');
    expect(release.together).toMatchObject({ kept: 5, runsNeeded: 9, lost: [] });
  });

  it('does not combine updates that set one value to different numbers', async () => {
    const other = await add('Earlier still', { 'aeb.ttc_brake_s': 1.0 });
    const release = await check('U-102', other);
    expect(release.together).toBeNull();
    expect(release.conflicts).toEqual(['Brake threshold: 1.1 s in U-102, 1 s in U-103']);
  });

  it('takes the same value set twice as one change', async () => {
    const same = await add('The same again', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 });
    expect((await check('U-102', same)).together).toMatchObject({ kept: 0, runsNeeded: 20 });
  });

  it('refuses one update, unknown updates and updates of different approvals', async () => {
    expect(await checkRelease(f.deps, ['U-102'])).toMatchObject({ ok: false });
    expect(await checkRelease(f.deps, ['U-102', 'U-102'])).toMatchObject({ ok: false });
    expect(await checkRelease(f.deps, ['U-102', 'U-999'])).toMatchObject({ ok: false, error: expect.stringContaining('U-999') });
  });

  it('treats an update the viewer cannot open like one that does not exist', async () => {
    const hidden = await f.store.getUpdate('U-101');
    f.jira.hidden.add(hidden!.issueId);
    expect(await checkRelease(f.deps, ['U-101', 'U-102'])).toEqual(await checkRelease(f.deps, ['U-102', 'U-101']));
    expect(await checkRelease(f.deps, ['U-101', 'U-102'])).toMatchObject({ ok: false, error: expect.stringContaining('U-101') });
  });

  it('warns on one update about others it does not go together with', async () => {
    expect(await releaseRisks(f.deps, (await f.store.getUpdate('U-102'))!)).toEqual([]);
    const warning = await add('Earlier warning', { 'aeb.warn_lead_s': 2.2 });
    const clash = await add('Earlier still', { 'aeb.ttc_brake_s': 1.0 });
    expect(await releaseRisks(f.deps, (await f.store.getUpdate('U-102'))!)).toEqual([
      { updateId: clash, conflict: 'Brake threshold: 1.1 s in U-102, 1 s in U-104' },
      { updateId: warning, kept: 0, total: 10, runsNeeded: 20, lost: 5 },
    ]);
    expect(await releaseRisks(f.deps, (await f.store.getUpdate('U-101'))!)).toEqual([]);
  });

  it('warns about a change nobody has saved yet, too', async () => {
    const trial = await riskOfChange(f.deps, SAMPLE_CATALOG, { parameters: { 'aeb.warn_lead_s': 2.2 }, components: {} });
    expect(trial).toEqual([{ updateId: 'U-102', kept: 0, total: 10, runsNeeded: 20, lost: 5 }]);
    expect(await riskOfChange(f.deps, SAMPLE_CATALOG, { parameters: { 'aeb.ttc_brake_s': 1.0 }, components: {} })).toEqual([
      { updateId: 'U-102', conflict: 'Brake threshold: 1 s in this change, 1.1 s in U-102' },
    ]);
  });

  it('turns the release into an update of its own, with every change', async () => {
    const warning = await add('Earlier warning', { 'aeb.warn_lead_s': 2.2 });
    const made = await assessRelease(f.deps, PLAN, ['U-101', 'U-102', warning], null);
    expect(made).toMatchObject({ ok: true, updateId: 'U-104' });
    const { revision, update, result } = (await loadReview(f.store, 'U-104'))!;
    expect(update.summary).toBe('U-101, U-102 and U-103 in one release');
    expect(revision.parameters).toMatchObject({ 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2, 'ivi.theme': 'light' });
    expect(revision.components).toMatchObject({ 'ivi-app': '9.1.0', 'aeb-ctrl': '4.1.0' });
    expect(result.counts['needs-evidence']).toBe(10);
    const issue = f.jira.issues.at(-1)!;
    expect(JSON.stringify(issue)).toContain('Combines U-101');
  });

  it('uses the current revision of each update', async () => {
    const warning = await add('Earlier warning', { 'aeb.warn_lead_s': 2.2 });
    await saveRevision(f.deps, { updateId: warning, baseRevision: 1, edits: { 'aeb.warn_lead_s': 2.0 } });
    expect((await check('U-102', warning)).together).toMatchObject({ kept: 5, runsNeeded: 9, lost: [] });
  });
});
