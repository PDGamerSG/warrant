// The whole test matrix of UN R152, 02 series, Supplement 3 (OJ L 2024/2497),
// written out again from the tables in paragraphs 5.2.x.4 and 6.4 to 6.7.

import { describe, expect, it } from 'vitest';
import {
  ALL_CASES,
  MODELED_CASES,
  caseLabel,
  casesFor,
  conditionsFor,
  failedShareLimit,
  groupOfCase,
  impactSpeedLimit,
  limitFor,
} from '../../src/engine/regulation';
import type { TestGroup, VehicleCategory } from '../../src/engine/types';

const speeds = (category: VehicleCategory, scenario: string, load: string) =>
  ALL_CASES.filter((c) => c.category === category && c.scenario === scenario && c.load === load).map((c) => c.subjectSpeed.nominal);

describe('the whole R152 test matrix', () => {
  it.each([
    // category, scenario, maximum mass, running order
    ['M1', 'stationary-car', [20, 40, 60], [20, 42, 60]],
    ['M1', 'moving-car', [30, 60], [30, 60]],
    ['M1', 'crossing-pedestrian', [20, 40, 60], [20, 42, 60]],
    ['M1', 'crossing-bicycle', [20, 38, 60], [20, 40, 60]],
    ['N1', 'stationary-car', [20, 38, 60], [20, 42, 60]],
    ['N1', 'moving-car', [30, 58], [30, 60]],
    ['N1', 'crossing-pedestrian', [20, 38, 60], [20, 42, 60]],
    ['N1', 'crossing-bicycle', [20, 36, 60], [20, 40, 60]],
  ] as const)('%s %s uses the speeds of the regulation', (category, scenario, maxMass, runningOrder) => {
    expect(speeds(category, scenario, 'max-mass')).toEqual(maxMass);
    expect(speeds(category, scenario, 'running-order')).toEqual(runningOrder);
  });

  it('has 44 cases with unique ids, 22 per vehicle category', () => {
    expect(ALL_CASES).toHaveLength(44);
    expect(new Set(ALL_CASES.map((c) => c.id)).size).toBe(44);
    expect(ALL_CASES.filter((c) => c.category === 'M1')).toHaveLength(22);
  });

  it('keeps the ten passenger-car car-to-car cases of the sample', () => {
    expect(casesFor('M1', ['car']).map((c) => c.id)).toEqual(MODELED_CASES.map((c) => c.id));
    expect(MODELED_CASES).toHaveLength(10);
  });

  it('gives the lowest speed of a scenario +2/-0 and every other speed +0/-2', () => {
    for (const c of ALL_CASES) {
      const lowest = c.subjectSpeed.nominal <= 30;
      expect([c.subjectSpeed.plus, c.subjectSpeed.minus], c.id).toEqual(lowest ? [2, 0] : [0, 2]);
    }
  });

  it('moves each target as its paragraph says', () => {
    const target = (scenario: string) => ALL_CASES.find((c) => c.scenario === scenario)!.targetSpeed;
    expect(target('stationary-car')).toBeNull();
    expect(target('moving-car')).toEqual({ nominal: 20, plus: 0, minus: 2 });
    expect(target('crossing-pedestrian')).toEqual({ nominal: 5, plus: 0.2, minus: 0.2 });
    expect(target('crossing-bicycle')).toEqual({ nominal: 15, plus: 0, minus: 1 });
  });

  it('asks crossings for a 0.1 m offset and more than 2,000 lux, cars for 0.2 m and 1,000', () => {
    for (const c of ALL_CASES) {
      expect(conditionsFor(c), c.id).toEqual(
        groupOfCase(c) === 'car' ? { maxOffsetM: 0.2, aboveLux: 1000 } : { maxOffsetM: 0.1, aboveLux: 2000 },
      );
    }
  });

  it('allows 10% failed runs for cars and pedestrians, 20% for bicycles', () => {
    expect((['car', 'pedestrian', 'bicycle'] as TestGroup[]).map(failedShareLimit)).toEqual([10, 10, 20]);
  });
});

/** Speed, limit at maximum mass, limit in running order; speeds with 0/0 up to the first listed are left out. */
const TABLES: Array<[VehicleCategory, TestGroup, number, Array<[number, number, number]>]> = [
  ['M1', 'car', 40, [[42, 10, 0], [45, 15, 15], [50, 25, 25], [55, 30, 30], [60, 35, 35]]],
  ['N1', 'car', 38, [[40, 10, 0], [42, 15, 0], [45, 20, 15], [50, 30, 25], [55, 35, 30], [60, 40, 35]]],
  ['M1', 'pedestrian', 40, [[42, 10, 0], [45, 15, 15], [50, 25, 25], [55, 30, 30], [60, 35, 35]]],
  ['N1', 'pedestrian', 38, [[40, 10, 0], [42, 15, 0], [45, 20, 15], [50, 30, 25], [55, 35, 30], [60, 40, 35]]],
  ['M1', 'bicycle', 38, [[40, 10, 0], [45, 25, 25], [50, 30, 30], [55, 35, 35], [60, 40, 40]]],
  ['N1', 'bicycle', 36, [[38, 15, 0], [40, 25, 0], [45, 30, 25], [50, 35, 30], [55, 40, 35], [60, 45, 40]]],
];

describe('impact-speed limits', () => {
  it.each(TABLES)('%s %s follows its table', (category, group, avoided, rows) => {
    expect(impactSpeedLimit(avoided, 'max-mass', category, group)).toBe(0);
    expect(impactSpeedLimit(avoided, 'running-order', category, group)).toBe(0);
    let below = avoided;
    for (const [speed, maxMass, runningOrder] of rows) {
      // Between two listed speeds the next higher row applies.
      for (const s of [speed, (below + speed) / 2]) {
        expect(impactSpeedLimit(s, 'max-mass', category, group), `${s} km/h, maximum mass`).toBe(maxMass);
        expect(impactSpeedLimit(s, 'running-order', category, group), `${s} km/h, running order`).toBe(runningOrder);
      }
      below = speed;
    }
    expect(impactSpeedLimit(60.1, 'max-mass', category, group)).toBeNull();
  });

  it('uses the closing speed for cars and the subject speed for a crossing target', () => {
    const bike = ALL_CASES.find((c) => c.id === 'bike-ro-40')!;
    const moving = ALL_CASES.find((c) => c.id === 'mov-mm-60')!;
    expect(limitFor(bike, { subjectSpeed: 39.5, targetSpeed: 15 })).toBe(0);
    expect(limitFor(moving, { subjectSpeed: 60, targetSpeed: 20 })).toBe(0);
    expect(limitFor(moving, { subjectSpeed: 60, targetSpeed: 18 })).toBe(10);
  });
});

describe('case names', () => {
  it('name the target, the speed, the load and a van', () => {
    const label = (id: string) => caseLabel(ALL_CASES.find((c) => c.id === id)!);
    expect(label('stat-mm-40')).toBe('Stationary car, 40 km/h, maximum mass');
    expect(label('ped-ro-42')).toBe('Crossing pedestrian, 42 km/h, running order');
    expect(label('bike-mm-38')).toBe('Crossing bicycle, 38 km/h, maximum mass');
    expect(label('n1-bike-mm-36')).toBe('Van: crossing bicycle, 36 km/h, maximum mass');
  });
});
