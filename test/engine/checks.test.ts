import { describe, expect, it } from 'vitest';
import { checkResults } from '../../src/engine/evaluate';
import { MODELED_CASES } from '../../src/engine/regulation';
import { build, run } from '../helpers';

const mm40 = MODELED_CASES.find((c) => c.id === 'stat-mm-40')!;

describe('per-check results', () => {
  it('reports every check in the case check set, in order', () => {
    const r = run('r1', build('B0'));
    expect(checkResults(r, mm40).map((c) => c.check)).toEqual(mm40.checks);
    expect(checkResults(r, mm40).every((c) => c.passed)).toBe(true);
  });

  it('judges impact speed against the table row for the measured closing speed', () => {
    const r = run('r1', build('B0'), { impactSpeed: 12, setup: { subjectSpeed: 39.4 } });
    const impact = checkResults(r, mm40).find((c) => c.check === 'impact-speed');
    expect(impact).toEqual({ check: 'impact-speed', passed: false, measuredKph: 12, limitKph: 0 });
  });

  it('fails a boolean check the run did not record', () => {
    const r = { ...run('r1', build('B0')), checks: [] };
    const timing = checkResults(r, mm40).find((c) => c.check === 'warning-timing');
    expect(timing).toEqual({ check: 'warning-timing', passed: false });
  });

  it('fails impact speed when the closing speed is above the table', () => {
    const r = run('r1', build('B0'), { setup: { subjectSpeed: 61 } });
    const impact = checkResults(r, mm40).find((c) => c.check === 'impact-speed');
    expect(impact).toMatchObject({ passed: false, limitKph: null });
  });
});
