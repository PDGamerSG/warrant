import { describe, expect, it } from 'vitest';
import { evaluateUpdate } from '../../src/engine/evaluate';
import { sampleInput } from '../../src/sample/aeb-sample';
import { toUpdateView } from '../../src/view/update-view';

const viewOf = (updateId: string, edits = {}) => {
  const input = sampleInput(updateId, edits);
  return toUpdateView(evaluateUpdate(input), input);
};

describe('update view', () => {
  it('does not say "20 new runs, not 20" when nothing is left', () => {
    const none = sampleInput('U-102', { 'aeb.ttc_brake_s': 0.9 });
    expect(toUpdateView(evaluateUpdate(none), none).headline).toBe('No test still counts: drive all 20 runs again');
  });

  it('summarises supported tests in plain counts', () => {
    const v = viewOf('U-102');
    expect(v.summary).toBe('5 of 10 tests still count · 5 need new runs · 0 on hold');
    expect(v.noImpactIdentified).toBe(false);
  });

  it('names the update-level finding for a no-impact update', () => {
    const v = viewOf('U-101');
    expect(v.headline).toBe('No impact identified: all 10 tests still count');
  });

  it('gives each row a label, a state label, a reason and a next action', () => {
    const v = viewOf('U-102');
    const ro60 = v.rows.find((r) => r.caseId === 'stat-ro-60');
    expect(ro60).toMatchObject({
      caseLabel: 'Stationary car, 60 km/h, driver only',
      stateLabel: 'Needs new runs',
      nextAction: 'Drive one more run on the new build',
    });
    expect(ro60?.why).toMatch(/two/i);
  });

  it('cites the lab reports and the assumption behind a carried test', () => {
    const v = viewOf('U-102');
    const mm40 = v.rows.find((r) => r.caseId === 'stat-mm-40');
    expect(mm40?.stateLabel).toBe('Still counts, by assumption');
    expect(mm40?.cited).toHaveLength(2);
    expect(mm40?.cited.every((c) => c.ref.startsWith('SAMPLE-LAB-'))).toBe(true);
    expect(mm40?.assumption).toMatchObject({ id: 'EQ-1', parameter: 'Brake threshold', range: '1–1.2 s' });
  });

  it('lists the changed parameters with old and new values', () => {
    const v = viewOf('U-102', { 'aeb.ttc_brake_s': 0.9 });
    expect(v.changes).toEqual([{ key: 'aeb.ttc_brake_s', label: 'Brake threshold', from: '1.2 s', to: '0.9 s' }]);
  });
});
