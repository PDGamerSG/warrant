// The question "was this software on the car?", asked of real test runs. The file holds the time
// before impact at which nine cars warned and braked in 1,212 published runs. Each group is one
// car in one test, repeated. See docs/real-runs.md for the sources.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { softwareDoubts } from '../../src/evidence/software-doubt';
import { MODELED_CASES } from '../../src/engine/regulation';
import type { ParameterDef, TestRun } from '../../src/engine/types';
import { SAMPLE_RUNS } from '../../src/sample/aeb-sample';
import { asks, REAL_TESTS } from '../../preview/real-runs';
import { build } from '../helpers';

interface Row {
  vehicle: string;
  test: string;
  car: boolean;
  brake: number | null;
  warn: number | null;
}

const rows = readFileSync(new URL('./real-runs.csv', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .slice(1)
  .map((line): Row => {
    const cells = [...line.matchAll(/"([^"]*)"|([^,]+)|(?<=,)(?=,|$)/g)].map((m) => m[1] ?? m[2] ?? '');
    const [, , vehicle, test, speed, target, unit, , brake, warn] = cells;
    const time = (v: string | undefined) => (v ? Number(v) : null);
    return { vehicle: vehicle!, test: `${vehicle} ${test} ${speed}/${target} ${unit}`, car: /, car\b/.test(test!), brake: time(brake), warn: time(warn) };
  });

const GAP = 0.1;
const SET = 1.2;
const testCase = MODELED_CASES.find((c) => c.id === 'stat-mm-40')!;
const parameters: ParameterDef[] = [{ key: 'brake', label: 'Brake threshold', unit: 's', influences: null, measuredAs: 'brake-start' }];
const approved = build('B1', { brake: SET });
const runOf = (id: string, buildId: string, set: number, time: number): TestRun => ({
  ...SAMPLE_RUNS[0]!,
  id,
  caseId: testCase.id,
  buildId,
  parameterSnapshot: { brake: set },
  setup: { ...SAMPLE_RUNS[0]!.setup, brakeStartTtcS: time },
});
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/**
 * Every run once with the approved software and once with software that brakes 0.1 s earlier or
 * later. Wrong is a question about the right software, and no question about the wrong one.
 */
function wrongAnswers(of: 'brake' | 'warn', car: boolean, beside: 'the same test' | 'one value for the car') {
  const timed = rows.flatMap((r) => (r.car === car && r[of] !== null ? [{ ...r, time: r[of]! }] : []));
  const by = (key: 'test' | 'vehicle') => {
    const groups = new Map<string, typeof timed>();
    for (const r of timed) groups.set(r[key], [...(groups.get(r[key]) ?? []), r]);
    return groups;
  };
  const perCar = new Map([...by('vehicle')].map(([v, list]) => [v, mean(list.map((r) => r.time))]));
  let asked = 0;
  let missed = 0;
  let runs = 0;
  for (const group of by('test').values()) {
    if (group.length < 3) continue;
    group.forEach((r, i) => {
      runs++;
      // An approval usually holds two runs of a test, so no more than two are used.
      const others = [group[(i + 1) % group.length]!, group[(i + 2) % group.length]!];
      // Without earlier runs of the test, the best a set value can be is right on average for this car.
      const held = beside === 'the same test' ? others.map((o, j) => runOf(`held-${j}`, 'B1', SET, o.time)) : [runOf('held', 'B1', SET, perCar.get(r.vehicle)!)];
      for (const gap of [GAP, -GAP]) {
        const doubts = (time: number) => softwareDoubts(runOf('new', 'U-1-b2', SET + gap, time), testCase, parameters, [approved], held).length;
        asked += doubts(r.time + gap);
        missed += 1 - doubts(r.time);
      }
    });
  }
  return { runs, asked: Math.round((asked / runs / 2) * 100), missed: Math.round((missed / runs / 2) * 100) };
}

describe('1,212 real test runs of nine cars', () => {
  it('are all read', () => {
    expect(rows).toHaveLength(1212);
    expect(new Set(rows.map((r) => r.vehicle)).size).toBe(9);
    expect(rows.filter((r) => r.brake !== null)).toHaveLength(1182);
    expect(rows.filter((r) => r.warn !== null)).toHaveLength(1112);
  });

  it('the start of braking tells two versions 0.1 s apart, beside earlier runs of the same test', () => {
    expect(wrongAnswers('brake', true, 'the same test')).toEqual({ runs: 129, asked: 14, missed: 17 });
    expect(wrongAnswers('brake', false, 'the same test')).toEqual({ runs: 1053, asked: 15, missed: 15 });
  });

  it('beside one value for the car it is little better than a coin', () => {
    expect(wrongAnswers('brake', true, 'one value for the car')).toEqual({ runs: 129, asked: 46, missed: 46 });
    expect(wrongAnswers('brake', false, 'one value for the car')).toEqual({ runs: 1053, asked: 42, missed: 42 });
  });

  it('the warning tells less', () => {
    expect(wrongAnswers('warn', true, 'the same test')).toEqual({ runs: 129, asked: 23, missed: 26 });
    expect(wrongAnswers('warn', false, 'the same test')).toEqual({ runs: 983, asked: 25, missed: 26 });
  });

  it('stand on the preview page as in the reports, for the five cars with a car as the target', () => {
    const times = rows.flatMap((r) => (r.car && r.brake !== null ? [`${r.vehicle} ${r.brake}`] : []));
    expect(REAL_TESTS.flatMap((t) => t.brakeStart.map((s) => `${t.car} ${s}`))).toEqual(times);
    expect(new Set(REAL_TESTS.map((t) => t.car))).toEqual(new Set(['A', 'B', 'C', 'D', 'E']));
  });

  it('on the preview page, Warrant asks in 105 of the 129 runs', () => {
    const of = (cars: string) => {
      const answers = REAL_TESTS.filter((t) => cars.includes(t.car)).flatMap((t) => t.brakeStart.map((_, i) => asks(t, i)));
      return [answers.filter(Boolean).length, answers.length];
    };
    expect(of('D')).toEqual([21, 28]);
    expect(of('ABCDE')).toEqual([105, 129]);
  });
});
