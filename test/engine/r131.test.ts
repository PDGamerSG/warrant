// The tests and limits of UN R131, 02 series, for heavy vehicles, written out from
// paragraphs 5.2, 6.1 to 6.6 and 6.9 of OJ L 2025/1329, read again on 21 December 2026.

import { describe, expect, it } from 'vitest';
import {
  REGULATIONS,
  caseLabel,
  casesFor,
  conditionsFor,
  impactSpeedLimit,
  isCaseId,
  limitFor,
  regulationOf,
  sourceOf,
} from '../../src/engine/regulation';
import { evaluateUpdate } from '../../src/engine/evaluate';
import type { HeavyClass, TestRun } from '../../src/engine/types';
import { APPROVAL, COMPONENTS, NO_RESTRICTIONS, PARAMETERS, build } from '../helpers';

const CLASSES: HeavyClass[] = ['light-derived', 'light-other', 'light-hydraulic', 'heavy'];
const speeds = (cls: HeavyClass, scenario: string, maxSpeed = 120, load = 'max-mass') =>
  casesFor(cls, ['car', 'pedestrian'], { maxSpeed })
    .filter((c) => c.scenario === scenario && c.load === load)
    .map((c) => c.subjectSpeed.nominal);

describe('the tests of UN R131', () => {
  it.each([
    // class, stationary car, moving car (20 km/h faster), pedestrian
    ['light-derived', [20, 50, 58], [40, 70, 78], [20, 26, 34]],
    ['light-other', [20, 70, 78], [40, 90, 98], [20, 28]],
    ['light-hydraulic', [20, 35, 43], [40, 55, 63], [20, 28]],
    ['heavy', [20, 70, 78], [40, 90, 98], [20, 28]],
  ] as const)('%s uses 20 km/h, the highest speed without impact, and 8 km/h more', (cls, stationary, moving, pedestrian) => {
    expect(speeds(cls, 'stationary-car')).toEqual(stationary);
    expect(speeds(cls, 'moving-car')).toEqual(moving);
    expect(speeds(cls, 'crossing-pedestrian')).toEqual(pedestrian);
  });

  it('stops at the highest speed the vehicle can go, and lists equal speeds once', () => {
    // 6.5 (c)(ii) names a truck limited to about 89 km/h.
    expect(speeds('heavy', 'moving-car', 89)).toEqual([40, 89]);
    expect(speeds('heavy', 'stationary-car', 89)).toEqual([20, 70, 78]);
    expect(speeds('heavy', 'stationary-car', 75)).toEqual([20, 70, 75]);
    expect(casesFor('heavy', ['car', 'pedestrian'], { maxSpeed: 89 })).toHaveLength(7);
    expect(casesFor('heavy', ['car', 'pedestrian'], { maxSpeed: 100 })).toHaveLength(8);
  });

  it('is driven fully loaded, and with the driver only where the Technical Service asked for it', () => {
    expect(speeds('heavy', 'stationary-car', 120, 'running-order')).toEqual([]);
    const both = casesFor('heavy', ['car', 'pedestrian'], { maxSpeed: 100, runningOrder: true });
    expect(both).toHaveLength(16);
    expect(new Set(both.map((c) => c.id)).size).toBe(16);
  });

  it('has tolerances of 2 km/h that end where the required speed range ends', () => {
    const c = (id: string, maxSpeed = 100) => casesFor('heavy', ['car', 'pedestrian'], { maxSpeed }).find((x) => x.id === id)!;
    expect(c('r131-stat-mm-70').subjectSpeed).toEqual({ nominal: 70, plus: 2, minus: 2 });
    expect(c('r131-stat-mm-20').subjectSpeed).toEqual({ nominal: 20, plus: 2, minus: 2 });
    // 5.2.2.3: pedestrians from 20 km/h.
    expect(c('r131-ped-mm-20').subjectSpeed).toEqual({ nominal: 20, plus: 2, minus: 0 });
    expect(c('r131-ped-mm-20').targetSpeed).toEqual({ nominal: 5, plus: 0, minus: 0.4 });
    // 6.5 in ECE/TRANS/WP.29/2022/76: +0/-2 for both vehicles.
    expect(c('r131-mov-mm-90').subjectSpeed).toEqual({ nominal: 90, plus: 0, minus: 2 });
    expect(c('r131-mov-mm-90').targetSpeed).toEqual({ nominal: 20, plus: 0, minus: 2 });
    expect(c('r131-stat-mm-75', 75).subjectSpeed).toEqual({ nominal: 75, plus: 0, minus: 2 });
  });

  it('has no bicycle test', () => {
    expect(casesFor('heavy', ['bicycle'], { maxSpeed: 100 })).toEqual([]);
    expect(REGULATIONS['UN R131'].groups).toEqual(['car', 'pedestrian']);
  });

  it('allows an offset of 0.2 m for both targets, in 1,000 and 2,000 lux', () => {
    const [car, pedestrian] = ['stationary-car', 'crossing-pedestrian'].map((s) => casesFor('heavy', ['car', 'pedestrian'], { maxSpeed: 100 }).find((c) => c.scenario === s)!);
    expect(conditionsFor(car!)).toEqual({ maxOffsetM: 0.2, aboveLux: 1000 });
    expect(conditionsFor(pedestrian!)).toEqual({ maxOffsetM: 0.2, aboveLux: 2000 });
  });

  it('has ids and names of its own', () => {
    const [first] = casesFor('heavy', ['car'], { maxSpeed: 100 });
    expect(first).toMatchObject({ id: 'r131-stat-mm-20', category: 'heavy', paragraphs: ['5.2.1', '5.2.1.4', '6.4', '6.9'] });
    expect(caseLabel(first!)).toBe('Heavy vehicle: stationary car, 20 km/h, fully loaded');
    expect(['r131-mov-mm-89', 'stat-mm-40', 'n1-bike-mm-36'].every(isCaseId)).toBe(true);
    expect(['r131-bike-mm-20', 'r131-stat-mm-', 'stat-mm-45', 'x'].some(isCaseId)).toBe(false);
  });

  it('knows its edition and the paragraphs that R152 numbers differently', () => {
    expect(regulationOf('heavy')).toMatchObject({ name: 'UN R131', twoRuns: '6.9', share: '6.9.1', cause: '6.9.2', brakingDemand: '4' });
    expect(regulationOf('N1')).toMatchObject({ name: 'UN R152', twoRuns: '6.10', share: '6.10.1', cause: '6.10.2', brakingDemand: '5.0' });
    expect(sourceOf(REGULATIONS['UN R131'])).toBe('UN R131, 02 series, Supplement 1 (OJ L 2025/1329)');
    expect(sourceOf(REGULATIONS['UN R152'])).toBe('UN R152, 02 series, Supplement 3 (OJ L 2024/2497)');
  });
});

describe('the impact-speed limits of UN R131', () => {
  // Rows as printed: speed, then the classes in the order of the columns.
  const VEHICLE: number[][] = [
    [10, 0, 0, 0, 0], [20, 0, 0, 0, 0], [30, 0, 0, 0, 0], [35, 0, 0, 0, 0], [40, 0, 0, 15, 0], [50, 0, 0, 28, 0],
    [60, 25, 0, 40, 0], [70, 37, 0, 50, 0], [80, 49, 28, 61, 28], [90, 60, 42, 71, 42], [100, 71, 54, 82, 54],
  ];
  const PEDESTRIAN: number[][] = [[20, 0, 0, 0, 0], [26, 0, 13, 13, 13], [30, 11, 18, 18, 18], [40, 24, 29, 29, 29], [50, 35, 39, 39, 39], [60, 46, 49, 49, 49]];

  it.each([
    ['car', VEHICLE],
    ['pedestrian', PEDESTRIAN],
  ] as const)('follow the %s table, for both loads, with the next higher row between two speeds', (group, rows) => {
    CLASSES.forEach((cls, column) => {
      rows.forEach(([speed, ...limits], i) => {
        const between = ((rows[i - 1]?.[0] ?? speed! - 2) + speed!) / 2;
        for (const s of [speed!, between]) {
          for (const load of ['max-mass', 'running-order'] as const) {
            expect(impactSpeedLimit(s, load, cls, group), `${cls} ${group} ${s} km/h`).toBe(limits[column]);
          }
        }
      });
      expect(impactSpeedLimit(rows.at(-1)![0]! + 0.1, 'max-mass', cls, group)).toBeNull();
    });
  });

  it('are read at the closing speed for a car, and at the own speed for a pedestrian', () => {
    const find = (id: string) => casesFor('heavy', ['car', 'pedestrian'], { maxSpeed: 100 }).find((c) => c.id === id)!;
    expect(limitFor(find('r131-mov-mm-90'), { subjectSpeed: 90, targetSpeed: 20 })).toBe(0);
    expect(limitFor(find('r131-mov-mm-98'), { subjectSpeed: 98, targetSpeed: 20 })).toBe(28);
    expect(limitFor(find('r131-ped-mm-28'), { subjectSpeed: 28, targetSpeed: 5 })).toBe(18);
  });
});

describe('the rule on a heavy vehicle', () => {
  it('is the same: two passing runs on the new values, inside the conditions of R131', () => {
    const cases = casesFor('heavy', ['pedestrian'], { maxSpeed: 89 });
    const base = build('B0');
    const next = build('B1', { 'aeb.ttc_brake_s': 1.1 });
    const run = (n: number, on: typeof base, over: Partial<TestRun['setup']> = {}, impactSpeed = 0): TestRun => ({
      id: `R${n}`,
      caseId: 'r131-ped-mm-20',
      buildId: on.id,
      vehicleVariant: 'V1',
      testPlanRevision: 'TP-3',
      parameterSnapshot: on.parameters,
      componentSnapshot: on.components,
      setup: { subjectSpeed: 20, targetSpeed: 5, load: 'max-mass', lateralOffsetM: 0.15, straightApproachS: 3, ttcAtFunctionalStartS: 4.5, surface: 'dry', slopePercent: 0, ambientC: 15, lightLux: 20000, fuelPercent: 80, ...over },
      impactSpeed,
      checks: (['warning-timing', 'warning-modes', 'braking-demand', 'activation'] as const).map((check) => ({ check, passed: true })),
      date: '2026-06-01',
      source: { ref: `LAB-${n}` },
    });
    const decide = (runs: TestRun[], to = next) =>
      evaluateUpdate({
        approval: { ...APPROVAL, regulation: 'UN R131', cases },
        parameters: PARAMETERS,
        components: COMPONENTS,
        revision: { updateId: 'U-1', revision: 1, fromBuild: base, toBuild: to },
        evidence: { builds: [base, next], runs, reports: [], assumptions: [], resolutions: [] },
        access: NO_RESTRICTIONS,
        asOf: '2026-12-21',
      }).cases[0]!;
    expect(decide([run(1, base), run(2, base)], base).state).toBe('carried-forward');
    expect(decide([run(1, base), run(2, base)])).toMatchObject({ state: 'needs-evidence', runsNeeded: 2 });
    // 21 km/h is inside the tolerance and falls into the 26 km/h row, where 13 km/h is allowed.
    expect(decide([run(1, next, { subjectSpeed: 21 }, 13), run(2, next)]).state).toBe('carried-forward');
    expect(decide([run(1, next, {}, 13), run(2, next)]).state).toBe('on-hold');
    expect(decide([run(1, next, { subjectSpeed: 19.5 }), run(2, next)])).toMatchObject({ state: 'needs-evidence', reason: 'second-run-needed' });
  });
});
