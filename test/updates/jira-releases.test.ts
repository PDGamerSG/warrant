import { beforeEach, describe, expect, it } from 'vitest';
import { setPace } from '../../src/approvals/pace';
import { SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { createUpdate } from '../../src/updates/create';
import { jiraWork } from '../../src/updates/jira-work';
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
  const releases = async () => (await jiraWork(f.deps, null, '2026-12-19')).releases;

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
        approvals: [{ approvalId: 'sample-approval', approvalName: expect.any(String), updateIds: ['U-102', other], kept: 0, total: 10, runsNeeded: 20, lost: 5, conflicts: [], withRequests: null, track: { days: 4, startBy: '2026-12-07', late: true } }],
        notAssessed: [],
      },
      { id: '502', name: '2027.01', date: null, approvals: [expect.objectContaining({ updateIds: ['U-101'], kept: 10, runsNeeded: 0, lost: 0 })], notAssessed: [] },
    ]);
  });

  it('says when driving has to start for the release, at the pace of the team', async () => {
    await plan('U-102', { ...DECEMBER, releaseDate: '2027-02-15' });
    // Nine runs are two days at six a day; the report takes five more.
    expect((await releases())[0]!.approvals[0]!.track).toEqual({ days: 2, startBy: '2027-02-04', late: false });
    await setPace(f.deps, 'sample-approval', { runsPerDay: 9, daysAfter: 0 });
    expect((await releases())[0]!.approvals[0]!.track).toEqual({ days: 1, startBy: '2027-02-12', late: false });
    await plan('U-102', { id: '503', name: '2027.02' });
    expect((await releases())[0]!.approvals[0]!.track).toEqual({ days: 1, startBy: null, late: false });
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
    expect(release!.notAssessed).toMatchObject([
      { issueKey: request.key, summary: 'Warn the driver earlier', names: ['Warning lead time: 2 s to 2.2 s'], answer: { kept: 10, runsNeeded: 0 } },
      { issueKey: unclear.key, summary: 'Lower the brake threshold', names: ['Brake threshold: new value unclear'], answer: null },
    ]);
  });

  it('says what the release comes to once those requests are in the car too', async () => {
    await plan('U-102', DECEMBER);
    f.jira.write('Warn the driver earlier', 'Change the warning lead time from 2.0 s to 2.2 s.').fields.fixVersions = [DECEMBER];
    f.jira.write('Lower the brake threshold', 'By 0.1 s, says the field team.').fields.fixVersions = [DECEMBER];
    const [release] = await releases();
    // The one without a readable value cannot be part of any number.
    expect(release!.approvals[0]).toMatchObject({ updateIds: ['U-102'], kept: 5, runsNeeded: 9, withRequests: { issueKeys: ['KAN-3'], kept: 0, total: 10, runsNeeded: 20, conflicts: [] } });
    // More runs take more days, so the last day to start comes earlier.
    expect(release!.approvals[0]!.track).toMatchObject({ days: 2, startBy: '2026-12-09' });
    expect(release!.approvals[0]!.withRequests!.track).toMatchObject({ days: 4, startBy: '2026-12-07' });
  });

  it('decides a release that holds nothing but requests nobody has assessed', async () => {
    const one = f.jira.write('Warn earlier', 'Change the warning lead time from 2.0 s to 2.2 s.');
    const two = f.jira.write('Brake later', 'Change the brake threshold from 1.2 s to 1.1 s.');
    for (const i of [one, two]) i.fields.fixVersions = [DECEMBER];
    const [release] = await releases();
    // Alone they cost 0 and 9 runs, in one car 20.
    expect(release!.notAssessed.map((r) => r.answer?.runsNeeded)).toEqual([0, 9]);
    expect(release!.approvals).toMatchObject([
      { approvalId: 'sample-approval', updateIds: [], kept: null, conflicts: [], withRequests: { issueKeys: [one.key, two.key], kept: 0, total: 10, runsNeeded: 20, track: { days: 4, startBy: '2026-12-07', late: true } } },
    ]);
  });

  it('names a request that contradicts an update of the same release', async () => {
    await plan('U-102', DECEMBER);
    f.jira.write('Brake even later', 'Change the brake threshold from 1.2 s to 1.0 s.').fields.fixVersions = [DECEMBER];
    expect((await releases())[0]!.approvals[0]!.withRequests).toEqual({ issueKeys: ['KAN-3'], kept: null, total: null, runsNeeded: null, conflicts: ['Brake threshold: 1.1 s in U-102, 1 s in KAN-3'], track: null });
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

  it('looks in the space of the page too, where the viewer can open no update', async () => {
    for (const id of ['U-101', 'U-102']) f.jira.hidden.add((await f.store.getUpdate(id))!.issueId);
    f.jira.write('Warn the driver earlier', 'Change the warning lead time from 2.0 s to 2.2 s.').fields.fixVersions = [JANUARY];
    expect((await jiraWork(f.deps, null)).releases).toEqual([]);
    expect((await jiraWork(f.deps, '10000')).releases).toMatchObject([{ name: '2027.01', approvals: [{ updateIds: [] }], notAssessed: [{ names: ['Warning lead time: 2 s to 2.2 s'] }] }]);
  });

  it('does not read work items against the sample where nobody loaded it', async () => {
    f = fakeDeps();
    f.jira.write('Warn the driver earlier', 'Change the warning lead time from 2.0 s to 2.2 s.').fields.fixVersions = [JANUARY];
    expect(await jiraWork(f.deps, '10000')).toEqual({ releases: [], requests: [], more: false });
  });
});
