import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { createUpdate } from '../../src/updates/create';
import { plannedReleases } from '../../src/updates/planned';
import { PLAN, fakeDeps } from '../fakes/deps';

const DECEMBER = { id: '501', name: '2026.12', releaseDate: '2026-12-18' };
const JANUARY = { id: '502', name: '2027.01' };

describe('releases that are planned in Jira', () => {
  let f: ReturnType<typeof fakeDeps>;
  const plan = async (updateId: string, ...versions: object[]) => {
    const { issueId } = (await f.store.getUpdate(updateId))!;
    f.jira.issues.find((i) => i.id === issueId)!.fields.fixVersions = versions;
  };
  const warning = async () => {
    const made = await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { title: 'Earlier warning', edits: { 'aeb.warn_lead_s': 2.2 }, components: {}, retryOf: null });
    if (!made.ok) throw new Error(made.error);
    return made.updateId;
  };
  const releases = async () => (await plannedReleases(f.deps, null)).releases;

  beforeEach(async () => {
    f = fakeDeps();
    await loadSample(f.deps, PLAN);
  });

  it('decides the updates of one fix version as one car would get them', async () => {
    const other = await warning();
    await plan('U-102', DECEMBER);
    await plan(other, DECEMBER);
    await plan('U-101', JANUARY);
    expect(await releases()).toEqual([
      {
        id: '501',
        name: '2026.12',
        date: '2026-12-18',
        approvals: [{ approvalId: 'sample-approval', approvalName: expect.any(String), updateIds: ['U-102', other], kept: 0, total: 10, runsNeeded: 20, lost: 5, conflicts: [] }],
        notAssessed: [],
      },
      { id: '502', name: '2027.01', date: null, approvals: [expect.objectContaining({ updateIds: ['U-101'], kept: 10, runsNeeded: 0, lost: 0 })], notAssessed: [] },
    ]);
  });

  it('finds a change request in the release that nobody has assessed', async () => {
    await plan('U-102', DECEMBER);
    const request = f.jira.write('Warn the driver earlier', 'Change the warning lead time from 2.0 s to 2.2 s.');
    request.fields.fixVersions = [DECEMBER];
    const unclear = f.jira.write('Lower the brake threshold', 'By 0.1 s, says the field team.');
    unclear.fields.fixVersions = [DECEMBER];
    const unrelated = f.jira.write('New theme for the radio');
    unrelated.fields.fixVersions = [DECEMBER];
    const [release] = await releases();
    expect(release!.notAssessed).toEqual([
      { issueKey: request.key, summary: 'Warn the driver earlier', names: ['Warning lead time: 2 s to 2.2 s'] },
      { issueKey: unclear.key, summary: 'Lower the brake threshold', names: ['Brake threshold: new value unclear'] },
    ]);
  });

  it('leaves out released versions, re-test tasks and work items that name no braking value', async () => {
    await plan('U-102', { ...DECEMBER, released: true });
    f.jira.write('New theme for the radio').fields.fixVersions = [JANUARY];
    expect(await releases()).toEqual([]);
  });

  it('names what contradicts instead of deciding it', async () => {
    const made = await createUpdate(f.deps, PLAN, SAMPLE_CATALOG, { title: 'Earlier still', edits: { 'aeb.ttc_brake_s': 1.0 }, components: {}, retryOf: null });
    if (!made.ok) throw new Error(made.error);
    await plan('U-102', DECEMBER);
    await plan(made.updateId, DECEMBER);
    expect((await releases())[0]!.approvals[0]).toMatchObject({ kept: null, runsNeeded: null, conflicts: ['Brake threshold: 1.1 s in U-102, 1 s in U-103'] });
  });

  it('shows nothing of work items the viewer cannot open', async () => {
    await plan('U-102', DECEMBER);
    const { issueId } = (await f.store.getUpdate('U-102'))!;
    f.jira.hidden.add(issueId);
    expect(await releases()).toEqual([]);
  });

  it('looks in the space of the page too, before any update is in a release', async () => {
    f = fakeDeps();
    f.jira.write('Warn the driver earlier', 'Change the warning lead time from 2.0 s to 2.2 s.').fields.fixVersions = [JANUARY];
    expect((await plannedReleases(f.deps, null)).releases).toEqual([]);
    expect((await plannedReleases(f.deps, '10000')).releases).toMatchObject([{ name: '2027.01', approvals: [], notAssessed: [{ names: ['Warning lead time: 2 s to 2.2 s'] }] }]);
  });
});
