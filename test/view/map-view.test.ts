import { describe, expect, it } from 'vitest';
import { evaluateAt } from '../../src/engine/evidence-map';
import { sampleInput } from '../../src/sample/aeb-sample';
import { segmentFor, toMapView } from '../../src/view/map-view';
import { toUpdateView } from '../../src/view/update-view';

const PARAMETER = { key: 'aeb.ttc_brake_s', label: 'Brake threshold', meaning: '', unit: 's', lo: 0.3, hi: 3, step: 0.05, proposed: 1.1 };

describe('map view', () => {
  const input = sampleInput('U-102');
  const view = toMapView(input, PARAMETER);

  it('gives the page the same case rows as a full evaluation, for every slider step', () => {
    for (let i = 0; i <= 54; i++) {
      const value = Math.round((0.3 + i * 0.05) * 100) / 100;
      const direct = toUpdateView(evaluateAt(input, PARAMETER.key, value), input).rows;
      const cases = segmentFor(view, value)!.cases;
      for (const row of direct) {
        expect(cases[row.caseId], `${value} ${row.caseId}`).toMatchObject({ state: row.state, why: row.why });
      }
    }
  });

  it('returns nothing outside the range', () => {
    expect(segmentFor(view, 0.1)).toBeUndefined();
    expect(segmentFor(view, NaN)).toBeUndefined();
  });

  it('labels the ranges and marks the proposal and the value before the update', () => {
    expect(view.segments.map((s) => s.label)).toEqual(['0.3 to <1', '1 to <1.1', '1.1', '>1.1 to <1.2', '1.2', '>1.2 to 3']);
    expect(view.segments.map((s) => s.marks)).toEqual([[], [], ['Proposed'], [], ['Before the update'], []]);
  });

  it('says which changed values need the fewest new runs', () => {
    expect(view.fewestText).toBe('Of the changed values, exactly 1.1 s needs the fewest new runs: 9.');
  });

  it('gives the chart one bar per range, split by state', () => {
    expect(view.chart.filter((d) => d.range === '1.1')).toEqual([
      { range: '1.1', cases: 5, state: 'Keeps evidence' },
      { range: '1.1', cases: 5, state: 'Needs new runs' },
    ]);
  });
});
