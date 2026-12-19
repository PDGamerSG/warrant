import { describe, expect, it } from 'vitest';
import { evidenceMap, evaluateAt } from '../../src/engine/evidence-map';
import { evaluateUpdate } from '../../src/engine/evaluate';
import { runsNeeded } from '../../src/engine/effort';
import { sampleInput } from '../../src/sample/aeb-sample';

const KEY = 'aeb.ttc_brake_s';
const sample = () => sampleInput('U-102');

describe('evidence map', () => {
  it('splits the range where the supported cases change', () => {
    const map = evidenceMap(sample(), KEY, { lo: 0.8, hi: 1.4 });
    expect(map.segments.map((s) => [s.from, s.to, s.supported, s.needsEvidence, s.runsNeeded])).toEqual([
      [0.8, 1.0, 0, 10, 20],
      [1.0, 1.1, 5, 5, 10],
      [1.1, 1.1, 5, 5, 9],
      [1.1, 1.2, 5, 5, 10],
      [1.2, 1.2, 10, 0, 0],
      [1.2, 1.4, 0, 10, 20],
    ]);
  });

  it('marks which ends belong to each segment, without gaps or overlaps', () => {
    const map = evidenceMap(sample(), KEY, { lo: 0.8, hi: 1.4 });
    const first = map.segments[0]!;
    expect([first.includesFrom, first.includesTo]).toEqual([true, false]);
    for (let i = 1; i < map.segments.length; i++) {
      const [a, b] = [map.segments[i - 1]!, map.segments[i]!];
      expect(a.to).toBe(b.from);
      expect(a.includesTo).toBe(!b.includesFrom);
    }
  });

  it('agrees with a direct evaluation at any value in the range', () => {
    const input = sample();
    const map = evidenceMap(input, KEY, { lo: 0.8, hi: 1.4 });
    for (let i = 0; i <= 600; i++) {
      const value = Math.round((0.8 + i * 0.001) * 1000) / 1000;
      const inside = map.segments.filter(
        (s) => (value > s.from || (s.includesFrom && value === s.from)) && (value < s.to || (s.includesTo && value === s.to)),
      );
      expect(inside, `value ${value}`).toHaveLength(1);
      const direct = evaluateAt(input, KEY, value);
      expect(inside[0]!.states, `value ${value}`).toEqual(Object.fromEntries(direct.cases.map((c) => [c.caseId, c.state])));
    }
  });

  it('names the proposal, the current value and the changed values that need the fewest new runs', () => {
    const map = evidenceMap(sample(), KEY, { lo: 0.8, hi: 1.4 });
    expect(map.proposed).toBe(1.1);
    expect(map.current).toBe(1.2);
    expect(map.fewest).toEqual({ runsNeeded: 9, leavesOutHolds: false, ranges: [{ from: 1.1, to: 1.1, includesFrom: true, includesTo: true }] });
  });

  it('refuses a parameter without a numeric value', () => {
    expect(() => evidenceMap(sample(), 'ivi.theme', { lo: 0, hi: 1 })).toThrow('ivi.theme has no numeric value');
  });
});

describe('new runs needed', () => {
  it('counts two runs per open case, or one where a passing run already matches', () => {
    // Four moving-target cases need a pair; stationary 60 km/h in running order has one run at 1.1 s.
    expect(runsNeeded(evaluateUpdate(sampleInput('U-102')).cases)).toBe(9);
    expect(runsNeeded(evaluateUpdate(sampleInput('U-101')).cases)).toBe(0);
  });
});
