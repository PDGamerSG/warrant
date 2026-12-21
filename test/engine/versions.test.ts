import { describe, expect, it } from 'vitest';
import { evaluateUpdate } from '../../src/engine/evaluate';
import type { TestRun, VersionStatement } from '../../src/engine/types';
import { assumption, build, evidence, input, run } from '../helpers';

const CASE = 'stat-mm-40';
const old = build('B0');
const statement = (from: string, to: string, over: Partial<VersionStatement> = {}): VersionStatement => ({
  kind: 'same-braking',
  id: `VS-${from}-${to}`,
  component: 'aeb-ctrl',
  from,
  to,
  basis: 'Release note RN-7: logging only.',
  reviewer: 'Validation lead',
  approvedAt: '2026-06-01',
  ...over,
});
const decide = (to: ReturnType<typeof build>, statements: VersionStatement[], runs: TestRun[] = [run('p1', old), run('p2', old)], assumptions = [assumption('EQ-1')]) =>
  evaluateUpdate(input(old, to, evidence({ runs, statements, assumptions }))).cases.find((c) => c.caseId === CASE)!;

describe('a new version that changes nothing else in braking', () => {
  const newer = build('B1', {}, { 'aeb-ctrl': '4.1.1' });

  it('costs every test while nobody says so, and none once someone does', () => {
    expect(decide(newer, [])).toMatchObject({ state: 'needs-evidence', reason: 'component-changed', runsNeeded: 2 });
    expect(decide(newer, [statement('4.1.0', '4.1.1')])).toMatchObject({ state: 'carried-forward', citedEvidence: ['p1', 'p2'] });
  });

  it('leaves the changed values to their own assumption', () => {
    const both = build('B2', { 'aeb.ttc_brake_s': 1.1 }, { 'aeb-ctrl': '4.1.1' });
    expect(decide(both, [statement('4.1.0', '4.1.1')])).toMatchObject({ state: 'carried-forward-under-assumption', assumptionId: 'EQ-1' });
    expect(decide(both, [statement('4.1.0', '4.1.1')], undefined, [])).toMatchObject({ state: 'needs-evidence', reason: 'no-assumption-for-case' });
    expect(decide(both, [])).toMatchObject({ reason: 'component-changed' });
  });

  it('goes step by step through the versions in between', () => {
    const third = build('B3', {}, { 'aeb-ctrl': '4.1.2' });
    expect(decide(third, [statement('4.1.0', '4.1.1')]).state).toBe('needs-evidence');
    expect(decide(third, [statement('4.1.0', '4.1.1'), statement('4.1.1', '4.1.2')]).state).toBe('carried-forward');
  });

  it('makes a failure on one version count on the other as well', () => {
    const failed = run('f1', newer, { impactSpeed: 12 });
    expect(decide(newer, [statement('4.1.0', '4.1.1')], [run('p1', old), run('p2', old), failed])).toMatchObject({ state: 'on-hold', citedEvidence: ['f1'] });
  });

  it('counts only for its own component, from its day on, and until it is withdrawn', () => {
    for (const over of [{ component: 'radar-fw' }, { approvedAt: '2027-01-01' }, { withdrawnAt: '2026-11-01' }]) {
      expect(decide(newer, [statement('4.1.0', '4.1.1', over)]).state, JSON.stringify(over)).toBe('needs-evidence');
    }
  });
});
