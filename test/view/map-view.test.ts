import { describe, expect, it } from 'vitest';
import { evaluateAt } from '../../src/engine/evidence-map';
import { sampleInput } from '../../src/sample/aeb-sample';
import { segmentFor, toMapView } from '../../src/view/map-view';
import { toUpdateView } from '../../src/view/update-view';

const PARAMETER = { key: 'aeb.ttc_brake_s', label: 'Brake threshold', meaning: '', unit: 's', lo: 0.3, hi: 3, step: 0.05, proposed: 1.1 };

describe('map view', () => {
  const input = sampleInput('U-102');
  const view = toMapView(input, PARAMETER);

  it('gives the page the same test rows as a full evaluation, for every slider step', () => {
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
    expect(view.segments.map((s) => s.label)).toEqual(['<1', '1–1.1', '1.1', '1.1–1.2', '1.2', '>1.2']);
    expect(view.segments.map((s) => s.marks)).toEqual([[], [], ['Saved'], [], ['Approved'], []]);
  });

  it('says which changed values need the fewest new runs', () => {
    expect(view.fewestText).toBe('No other change of it needs fewer new runs than the saved value: 9. 1.2 s is the approved value.');
  });

  it('names the values that would need fewer', () => {
    expect(toMapView(sampleInput('U-102', { 'aeb.ttc_brake_s': 0.9 }), { ...PARAMETER, proposed: 0.9 }).fewestText).toBe('Fewest new runs: 9 (exactly 1.1 s). 1.2 s is the approved value.');
  });

  it('says that it leaves out values with a test on hold', () => {
    const failed = { ...input.evidence.runs[0]!, id: 'failed', buildId: input.revision.toBuild.id, impactSpeed: 30, date: '2026-11-30' };
    const runs = [...input.evidence.runs, { ...failed, parameterSnapshot: input.revision.toBuild.parameters, componentSnapshot: input.revision.toBuild.components }];
    const held = toMapView({ ...input, evidence: { ...input.evidence, runs } }, PARAMETER);
    expect(segmentFor(held, 1.1)!.onHold).toBe(1);
    expect(held.fewestText).toMatch(/^Fewest new runs with no test on hold: /);
  });

  it('gives every test the runs it needs at every value, adding up to the total', () => {
    for (const s of view.segments) {
      expect(Object.values(s.cases).reduce((n, c) => n + c.runs, 0)).toBe(s.runsNeeded);
      expect(segmentFor(view, s.sample)).toBe(s);
    }
    expect(segmentFor(view, 1.1)!.cases).toMatchObject({ 'stat-mm-60': { runs: 0 }, 'stat-ro-60': { runs: 1 }, 'mov-mm-30': { runs: 2 } });
  });
});
