import { describe, expect, it } from 'vitest';
import { importRuns } from '../../src/evidence/import';
import { exampleOldSoftwareRow } from '../../src/evidence/run-row';
import { comparedWith, softwareDoubts } from '../../src/evidence/software-doubt';
import type { ParameterDef, TestRun } from '../../src/engine/types';
import { MODELED_CASES, casesFor } from '../../src/engine/regulation';
import { SAMPLE_APPROVAL, SAMPLE_CATALOG, SAMPLE_RUNS } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { loadReview } from '../../src/updates/review';
import { toCaseDetails } from '../../src/view/case-detail';
import { toHistory } from '../../src/view/history';
import { PLAN, fakeDeps } from '../fakes/deps';
import { build } from '../helpers';

const parameters: ParameterDef[] = [
  { key: 'brake', label: 'Brake threshold', unit: 's', influences: ['aeb.car'], measuredAs: 'brake-start' },
  { key: 'crossing', label: 'Brake threshold, crossing', unit: 's', influences: ['aeb.pedestrian'], measuredAs: 'brake-start' },
  { key: 'warn', label: 'Warning lead time', unit: 's', influences: null, measuredAs: 'warning' },
  { key: 'other', label: 'Highest active speed', unit: 'km/h', influences: null },
];
const approved = build('B1', { brake: 1.2, crossing: 1.0, warn: 2.0, other: 60 });
const run = (over: Partial<Record<string, number>>, setup: Partial<TestRun['setup']>, caseId = 'stat-mm-40'): TestRun => ({
  ...SAMPLE_RUNS[0]!,
  caseId,
  buildId: 'U-1-b2',
  parameterSnapshot: { ...approved.parameters, ...over } as TestRun['parameterSnapshot'],
  setup: { ...SAMPLE_RUNS[0]!.setup, ...setup },
});
const car = MODELED_CASES.find((c) => c.id === 'stat-mm-40')!;
const pedestrian = casesFor('M1', ['pedestrian'])[0]!;

describe('a run whose timing fits other software than it names', () => {
  it('is in doubt when braking began closer to the approved value than to its own', () => {
    expect(softwareDoubts(run({ brake: 1.1 }, { brakeStartTtcS: 1.21 }), car, parameters, [approved])).toEqual([
      { ref: SAMPLE_RUNS[0]!.source.ref, caseId: 'stat-mm-40', buildId: 'U-1-b2', what: 'Braking began', measured: '1.21 s', label: 'Brake threshold', named: '1.1 s', approved: '1.2 s', approvedBuildId: 'B1', earlier: null },
    ]);
    expect(softwareDoubts(run({ brake: 1.1 }, { brakeStartTtcS: 1.08 }), car, parameters, [approved])).toEqual([]);
  });

  it('is not in doubt at the same distance, without a measurement, or when both have the same value', () => {
    expect(softwareDoubts(run({ brake: 1.1 }, { brakeStartTtcS: 1.15 }), car, parameters, [approved])).toEqual([]);
    expect(softwareDoubts(run({ brake: 1.1 }, {}), car, parameters, [approved])).toEqual([]);
    expect(softwareDoubts(run({}, { brakeStartTtcS: 1.4 }), car, parameters, [approved])).toEqual([]);
    expect(softwareDoubts(run({ other: 70 }, { brakeStartTtcS: 1.2 }), car, parameters, [approved])).toEqual([]);
  });

  it('looks at the warning too, and only at values that act on the test', () => {
    expect(softwareDoubts(run({ warn: 2.4 }, { warningTtcS: 2.02 }), car, parameters, [approved])).toMatchObject([{ what: 'The warning came', label: 'Warning lead time', named: '2.4 s', approved: '2 s' }]);
    // The threshold for crossing targets says nothing about a car target.
    expect(softwareDoubts(run({ crossing: 1.2 }, { brakeStartTtcS: 1.0 }), car, parameters, [approved])).toEqual([]);
    expect(softwareDoubts(run({ crossing: 1.2 }, { brakeStartTtcS: 1.0 }, pedestrian.id), pedestrian, parameters, [approved])).toHaveLength(1);
  });

  it('is compared with every approved software, and the closest is named', () => {
    const newer = build('U-0-b1', { ...approved.parameters, brake: 1.4 });
    expect(softwareDoubts(run({ brake: 1.1 }, { brakeStartTtcS: 1.38 }), car, parameters, [approved, newer])).toMatchObject([{ approved: '1.4 s', approvedBuildId: 'U-0-b1' }]);
  });
});

describe('next to earlier runs of the same test on the approved software', () => {
  // A lab measures the start of braking later than the software sets it: here 0.25 s later.
  const earlier = (time: number, over: Partial<TestRun> = {}): TestRun => ({ ...run({}, { brakeStartTtcS: time }), id: `held-${time}`, buildId: 'B1', ...over });
  const held = [earlier(0.94), earlier(0.96)];

  it('the time is compared with what this test measured before', () => {
    // Beside the set values alone, 0.95 s would fit the new software.
    expect(softwareDoubts(run({ brake: 1.1 }, { brakeStartTtcS: 0.95 }), car, parameters, [approved])).toEqual([]);
    const [doubt] = softwareDoubts(run({ brake: 1.1 }, { brakeStartTtcS: 0.95 }), car, parameters, [approved], held);
    expect(doubt).toMatchObject({ measured: '0.95 s', named: '1.1 s', approved: '1.2 s', earlier: { runs: 2, mean: '0.95 s', expected: '0.85 s' } });
    expect(comparedWith(doubt!)).toBe('On the approved software (1.2 s), 2 earlier runs of this test measured 0.95 s on average. With 1.1 s, about 0.85 s was to be expected.');
    expect(softwareDoubts(run({ brake: 1.1 }, { brakeStartTtcS: 0.86 }), car, parameters, [approved], held)).toEqual([]);
  });

  it('no question is raised for a later threshold only because brakes need time to act', () => {
    const raised = run({ brake: 1.3 }, { brakeStartTtcS: 1.05 });
    expect(softwareDoubts(raised, car, parameters, [approved])).toHaveLength(1);
    expect(softwareDoubts(raised, car, parameters, [approved], held)).toEqual([]);
  });

  it('runs of other tests, of other software, and the run itself say nothing', () => {
    const others = [earlier(0.5, { caseId: 'mov-mm-30' }), earlier(0.5, { buildId: 'U-1-b2' }), earlier(0.5, { buildId: 'U-9-b1' })];
    expect(softwareDoubts(run({ brake: 1.1 }, { brakeStartTtcS: 1.21 }), car, parameters, [approved], others)).toMatchObject([{ earlier: null }]);
  });
});

describe('adding such a run', () => {
  async function loaded() {
    const f = fakeDeps();
    await loadSample(f.deps, PLAN);
    const review = async () => (await loadReview(f.store, 'U-102'))!;
    const { buildId } = (await review()).revision;
    const text = exampleOldSoftwareRow({ buildId, date: '2026-12-01', vehicleVariant: SAMPLE_APPROVAL.vehicleVariant, testPlanRevision: SAMPLE_APPROVAL.testPlanRevision });
    return { ...f, review, text, buildId };
  }

  it('asks first and stores nothing', async () => {
    const { deps, store, text, buildId } = await loaded();
    expect(await importRuns(deps, SAMPLE_CATALOG, text)).toEqual({
      ok: false,
      errors: [],
      doubts: [expect.objectContaining({ ref: 'SAMPLE-TRACK-OLD-1003', buildId, measured: '1.21 s', named: '1.1 s', approved: '1.2 s' })],
    });
    expect(await store.listRuns('sample-approval')).toEqual([]);
  });

  it('takes it once a person says that the software was right, and keeps that in the history', async () => {
    const { deps, store, text, review } = await loaded();
    expect(await importRuns(deps, SAMPLE_CATALOG, text, { softwareConfirmed: true })).toMatchObject({ ok: true, imported: [{ ref: 'SAMPLE-TRACK-OLD-1003', failedChecks: [] }] });
    expect(store.auditLog.at(-1)).toMatchObject({ action: 'results-added', detail: { softwareConfirmed: ['SAMPLE-TRACK-OLD-1003'] } });
    expect(toHistory([store.auditLog.at(-1)!], SAMPLE_CATALOG)[0]!.text).toContain('Confirmed the software of SAMPLE-TRACK-OLD-1003, whose timing fits other software better.');

    const { result, input } = await review();
    const item = toCaseDetails(result, input)['mov-mm-30']!.evidence.find((e) => e.ref === 'SAMPLE-TRACK-OLD-1003')!;
    expect(item.setup).toContain('braking began 1.21 s before impact');
    expect(item.note).toContain('Braking began 1.21 s before impact. That fits the approved software (1.2 s) better than this build (1.1 s). No earlier run of this test has the time');
  });

  it('uses the runs Warrant holds, once they have the time', async () => {
    const { deps, text, buildId } = await loaded();
    const approvedRun = text.replace(buildId, SAMPLE_CATALOG.baseline.id).replace('1.21', '1.05').replace('SAMPLE-TRACK-OLD-1003', 'SAMPLE-TRACK-9001');
    expect(await importRuns(deps, SAMPLE_CATALOG, approvedRun)).toMatchObject({ ok: true, imported: [{ ref: 'SAMPLE-TRACK-9001' }] });
    const outcome = await importRuns(deps, SAMPLE_CATALOG, text.replace('1.21', '1.04'));
    expect(outcome).toMatchObject({ ok: false, doubts: [{ measured: '1.04 s', earlier: { runs: 1, mean: '1.05 s', expected: '0.95 s' } }] });
  });

  it('does not ask about a run that names the approved software', async () => {
    const { deps, text, buildId } = await loaded();
    expect(await importRuns(deps, SAMPLE_CATALOG, text.replace(buildId, SAMPLE_CATALOG.baseline.id))).toMatchObject({ ok: true });
  });
});
