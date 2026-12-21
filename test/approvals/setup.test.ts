import { describe, expect, it } from 'vitest';
import { addAssumption, withdrawAssumption } from '../../src/approvals/assumptions';
import { exampleApproval } from '../../src/approvals/example';
import { checkApproval, createApproval, roundStep } from '../../src/approvals/setup';
import { runsNeeded } from '../../src/engine/effort';
import { loadSample } from '../../src/sample/loader';
import { createUpdate } from '../../src/updates/create';
import { startOver } from '../../src/updates/reset';
import { loadReview } from '../../src/updates/review';
import { PLAN, fakeDeps } from '../fakes/deps';

const TODAY = '2026-12-19';
const draft = exampleApproval();
const checked = (over: object) => checkApproval({ ...draft, ...over }, TODAY);
const errorsOf = (over: object) => {
  const r = checked(over);
  if (r.ok) throw new Error('expected errors');
  return r.errors;
};
/** The example's software table with one cell changed. */
const software = (key: string, from: string, to: string) => ({
  software: draft.software
    .split('\n')
    .map((l) => (l.startsWith(`${key},`) ? l.replace(from, to) : l))
    .join('\n'),
});

describe('checking an approval before it is stored', () => {
  it('accepts the van example: 22 tests, 44 runs, every test complete', () => {
    const r = checked({});
    if (!r.ok) throw new Error(r.errors.join('\n'));
    expect(r.check).toEqual({ cases: 22, runs: 44, complete: 22, warnings: [] });
    expect(r.catalog.baseline.parameters['aeb.car_ttc_s']).toBe(1.3);
    expect(r.catalog.parameters.find((p) => p.key === 'aeb.crossing_ttc_s')).toMatchObject({
      influences: ['aeb.pedestrian', 'aeb.bicycle'],
      declaration: { by: 'System engineer (sample)', date: '2026-01-19' },
      tryable: { lo: 0.6, hi: 1.6, step: 0.05 },
    });
  });

  it('asks for every missing fact at once', () => {
    expect(errorsOf({ name: '', category: 'M2', groups: [], vehicleVariant: '', testPlanRevision: '', rxswin: '', build: 'U-102-b1003', software: '' })).toHaveLength(8);
  });

  it('takes "does not affect braking" only with a name, a date and a basis', () => {
    expect(errorsOf(software('nav-app', 'System engineer (sample),2026-01-19,', ',,'))).toEqual([
      'Software values, row 7, declared_by: say who declared that it does not affect every braking test.',
      'Software values, row 7, declared_on: give the date of that declaration as YYYY-MM-DD, not in the future.',
    ]);
  });

  it('names the row and the column of a bad value', () => {
    expect(errorsOf(software('aeb.warn_lead_s', '2.2', '9'))).toEqual(['Software values, row 3, value: 9 lies outside lowest and highest.']);
    expect(errorsOf(software('aeb-ctrl', 'yes', 'maybe'))[0]).toBe(
      'Software values, row 5, affects: expected yes, no, or the test groups car, pedestrian, bicycle, got "maybe".',
    );
  });

  it('takes what a lab measures of a value, for a number in seconds only', () => {
    const r = checked({});
    expect(r.ok && r.catalog.parameters.map((p) => [p.key, p.measuredAs])).toEqual([
      ['aeb.car_ttc_s', 'brake-start'],
      ['aeb.crossing_ttc_s', 'brake-start'],
      ['aeb.warn_lead_s', 'warning'],
      ['aeb.max_speed_kph', undefined],
    ]);
    expect(errorsOf(software('aeb.warn_lead_s', ',warning', ',horn'))).toEqual(['Software values, row 3, measured_as: expected brake_start or warning, got "horn".']);
    expect(errorsOf(software('aeb.max_speed_kph', ',yes,speed up to which emergency braking is active,,,,,', ',yes,speed up to which emergency braking is active,,,,,warning'))).toEqual([
      'Software values, row 4, measured_as: only a time before impact, in s, can be measured this way.',
    ]);
    expect(errorsOf(software('aeb-ctrl', 'UN R13-H,', 'UN R13-H,warning'))).toEqual(['Software values, row 5, measured_as: only a value can be measured, not a component.']);
  });

  it('refuses an approval in which nothing affects braking', () => {
    const only = [draft.software.split('\n')[0], draft.software.split('\n').at(-1)].join('\n');
    expect(errorsOf({ software: only })).toEqual(['Software values: at least one value or component must affect braking.']);
  });

  it('refuses runs on other software or for tests the approval does not have', () => {
    expect(errorsOf({ build: 'OTHER-1' })[0]).toBe('Test runs: Row 1, build: VAN-SW-2026.1 is not a build Warrant knows.');
    expect(errorsOf({ groups: ['car'] })[0]).toBe('Test runs: Row 21, case: n1-ped-mm-20 is not a test of this approval.');
  });

  it('warns about tests without a pair and runs that cannot count, but lets them through', () => {
    const lines = draft.runs.split('\n');
    const oneMissing = checked({ runs: lines.filter((_, i) => i !== 2).join('\n') });
    expect(oneMissing.ok && oneMissing.check).toMatchObject({
      complete: 21,
      warnings: ['No accepted pair of runs for one test: Van: stationary car, 20 km/h, fully loaded.'],
    });
    const otherPlan = checked({ testPlanRevision: 'TP-VAN-02' });
    expect(otherPlan.ok && otherPlan.check.complete).toBe(0);
    expect(otherPlan.ok && otherPlan.check.warnings[1]).toMatch(/^44 runs do not count/);
  });

  it('picks a round slider step', () => {
    expect([roundStep(0.6, 1.8), roundStep(40, 130), roundStep(0, 1), roundStep(1, 1.4)]).toEqual([0.05, 2, 0.05, 0.02]);
  });
});

describe('an approval of your own', () => {
  async function withVan() {
    const f = fakeDeps();
    await loadSample(f.deps, PLAN);
    const created = await createApproval(f.deps, PLAN, draft, TODAY, null);
    if (!created.ok) throw new Error(created.errors.join('\n'));
    const { catalog } = (await f.store.getApproval(created.approvalId))!;
    return { ...f, created, catalog };
  }

  it('gets its own Jira work item and id', async () => {
    const { created, jira } = await withVan();
    expect(created).toMatchObject({ ok: true, approvalId: 'A-1', issueKey: 'KAN-3' });
    expect(jira.issues[2]!.fields.summary).toBe('A-1 · Sample N1 van AEBS approval (fictional)');
  });

  it('is created once when the answer of Jira is lost', async () => {
    const { store, jira, deps } = fakeDeps();
    jira.loseNextResponse = true;
    jira.lagIndex = true;
    const first = await createApproval(deps, PLAN, draft, TODAY, null);
    expect(first).toMatchObject({ ok: false, pending: 'A-1' });
    jira.indexAll();
    expect(await createApproval(deps, PLAN, draft, TODAY, 'A-1')).toMatchObject({ ok: true, approvalId: 'A-1' });
    expect(jira.issues).toHaveLength(1);
    expect(await store.listApprovals()).toHaveLength(1);
  });

  it('decides an update of its crossing threshold: cars keep their evidence, crossings need 24 runs', async () => {
    const { store, deps, catalog } = await withVan();
    const update = await createUpdate(deps, PLAN, catalog, { title: 'Earlier crossing brake', edits: { 'aeb.crossing_ttc_s': 1.1 }, components: {}, retryOf: null });
    if (!update.ok) throw new Error(update.error);
    const review = (await loadReview(store, update.updateId))!;
    expect(review.update.approvalId).toBe('A-1');
    expect(review.result.counts).toMatchObject({ 'carried-forward': 10, 'needs-evidence': 12 });
    expect(runsNeeded(review.result.cases)).toBe(24);
  });

  it('can carry the crossing tests with an assumption added to it, and loses them when it is withdrawn', async () => {
    const { store, deps, catalog } = await withVan();
    const update = await createUpdate(deps, PLAN, catalog, { title: 'Earlier crossing brake', edits: { 'aeb.crossing_ttc_s': 1.1 }, components: {}, retryOf: null });
    if (!update.ok) throw new Error(update.error);
    const supported = async () => {
      const { counts } = (await loadReview(store, update.updateId, {}, '2026-12-19'))!.result;
      return [counts['carried-forward'], counts['carried-forward-under-assumption']];
    };
    const added = await addAssumption(deps, catalog, {
      parameter: 'aeb.crossing_ttc_s',
      lo: 0.9,
      hi: 1.2,
      caseIds: catalog.approval.cases.map((c) => c.id),
      basis: 'Study CS-31 (sample).',
      expiresAt: null,
    });
    expect(await supported()).toEqual([10, 12]);
    await withdrawAssumption(deps, catalog, { assumptionId: added.ok ? added.id : '', reason: 'Another camera version.' });
    expect(await supported()).toEqual([10, 0]);
  });

  it('is left alone when the sample starts over', async () => {
    const { store, deps, catalog } = await withVan();
    await createUpdate(deps, PLAN, catalog, { title: 'Earlier crossing brake', edits: { 'aeb.crossing_ttc_s': 1.1 }, components: {}, retryOf: null });
    expect(await startOver(deps)).toMatchObject({ ok: true });
    expect((await store.listUpdates()).map((u) => u.approvalId)).toEqual(['A-1']);
    expect(await store.listApprovals()).toHaveLength(1);
    expect((await loadReview(store, (await store.listUpdates())[0]!.id))?.result.counts['carried-forward']).toBe(10);
  });
});

describe('other regulations a component also serves', () => {
  const withRegulations = (text: string) => checkApproval({ ...exampleApproval(), software: exampleApproval().software.replace(/UN R79,$/m, `${text},`) }, '2026-12-19');

  it('are kept in one spelling, without UN R152 itself', () => {
    const checked = withRegulations('r79; UNECE R155;UN R152; GB/T 39323');
    expect(checked).toMatchObject({ ok: true });
    if (checked.ok) expect(checked.catalog.components.find((c) => c.key === 'camera-fw')!.regulations).toEqual(['UN R79', 'UN R155', 'GB/T 39323']);
  });

  it('are refused when a part is no name', () => {
    expect(withRegulations('R79; <script>')).toMatchObject({ ok: false, errors: [expect.stringContaining('also_serves')] });
  });

  it('can be left out with the measured value, as in tables made before', () => {
    const lines = exampleApproval().software.split('\n').map((l) => l.replace(/,[^,]*,[^,]*$/, ''));
    expect(checkApproval({ ...exampleApproval(), software: lines.join('\n') }, '2026-12-19')).toMatchObject({ ok: true });
  });
});
