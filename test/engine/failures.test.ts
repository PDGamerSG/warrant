import { describe, expect, it } from 'vitest';
import { runsNeeded } from '../../src/engine/effort';
import { evaluateUpdate } from '../../src/engine/evaluate';
import type { Assumption, Resolution, TestRun } from '../../src/engine/types';
import { assumption, build, evidence, input, run } from '../helpers';

const CASE = 'stat-mm-40';
const from = build('B0');
const to = build('B1', { 'aeb.ttc_brake_s': 1.1 });
const mid = build('Bmid', { 'aeb.ttc_brake_s': 1.15 });

const resolved = (id: string, kind: Resolution['kind'] = 'setup-fault'): Resolution => ({
  id: `res-${id}`,
  evidenceId: id,
  kind,
  technicalServiceRef: 'TS-1',
  note: 'n',
  reviewer: 'r',
  resolvedAt: '2026-06-02T00:00:00.000Z',
});
const dated = (r: TestRun, date: string): TestRun => ({ ...r, date });
const decide = (runs: TestRun[], assumptions: Assumption[] = [], resolutions: Resolution[] = []) =>
  evaluateUpdate(input(from, to, evidence({ builds: [mid], runs, assumptions, resolutions }))).cases.find((c) => c.caseId === CASE)!;

describe('failures inside an assumption', () => {
  const passes = [run('p1', from), run('p2', from)];

  it('hold the case: if results are interchangeable, so is the failure', () => {
    for (const on of [from, mid]) {
      const c = decide([...passes, run('f', on, { impactSpeed: 12 })], [assumption('EQ-1')]);
      expect(c, on.id).toMatchObject({ state: 'on-hold', holdReason: 'unresolved-failure', citedEvidence: ['f'] });
    }
  });

  it('do not hold a case that has its own pair on the new values', () => {
    const own = [run('n1', to), run('n2', to)];
    expect(decide([...own, run('f', from, { impactSpeed: 12 })], [assumption('EQ-1')]).state).toBe('carried-forward');
  });

  it('do not matter to an assumption whose range leaves them out', () => {
    const narrow = assumption('EQ-2', { lo: 1.1, hi: 1.2 });
    const low = build('Blow', { 'aeb.ttc_brake_s': 1.0 });
    const c = evaluateUpdate(
      input(from, to, evidence({ builds: [low], runs: [...passes, run('f', low, { impactSpeed: 12 })], assumptions: [narrow] })),
    ).cases.find((x) => x.caseId === CASE)!;
    expect(c.state).toBe('carried-forward-under-assumption');
  });

  it('release the case once resolved', () => {
    const c = decide([...passes, run('f', from, { impactSpeed: 12 })], [assumption('EQ-1')], [resolved('f')]);
    expect(c.state).toBe('carried-forward-under-assumption');
  });
});

describe('a failure on the new values themselves', () => {
  const carried = [run('p1', from), run('p2', from)];
  const failure = run('f', to, { impactSpeed: 12 });

  it('stops the assumption even after it is resolved: the case needs its own two runs', () => {
    expect(decide([...carried, failure], [assumption('EQ-1')])).toMatchObject({ state: 'on-hold', runsNeeded: 2 });
    expect(decide([...carried, failure], [assumption('EQ-1')], [resolved('f')])).toMatchObject({
      state: 'needs-evidence',
      reason: 'failed-on-new-values',
      runsNeeded: 2,
    });
  });

  it('is answered by two passing runs on those values', () => {
    const one = decide([...carried, failure, run('n1', to)], [assumption('EQ-1')], [resolved('f')]);
    expect(one).toMatchObject({ state: 'needs-evidence', reason: 'second-run-needed', runsNeeded: 1 });
    const two = decide([...carried, failure, run('n1', to), run('n2', to)], [assumption('EQ-1')], [resolved('f')]);
    expect(two.state).toBe('carried-forward');
  });
});

describe('the repeat limit of R152 6.10.1', () => {
  const pair = [run('p1', to), run('p2', to)];
  const fail = (id: string) => run(id, to, { impactSpeed: 12 });

  it('one resolved failure and two passes carry the case', () => {
    expect(decide([fail('f1'), ...pair], [], [resolved('f1')]).state).toBe('carried-forward');
  });

  it('two failures on the same inputs hold it, resolved or not', () => {
    const c = decide([fail('f1'), fail('f2'), ...pair], [], [resolved('f1'), resolved('f2')]);
    expect(c).toMatchObject({ state: 'on-hold', holdReason: 'failed-twice', citedEvidence: ['f1', 'f2'] });
  });

  it('counts failures under the assumption that would carry the case', () => {
    const base = [run('p1', from), run('p2', from)];
    const fails = [run('f1', from, { impactSpeed: 12 }), run('f2', mid, { impactSpeed: 12 })];
    expect(decide([...base, ...fails], [assumption('EQ-1')], [resolved('f1'), resolved('f2')])).toMatchObject({
      state: 'on-hold',
      holdReason: 'failed-twice',
    });
  });
});

describe('a failure that was not a test-setup fault', () => {
  const before = [dated(run('p1', to), '2026-03-01'), dated(run('p2', to), '2026-03-01')];
  const failure = dated(run('f', to, { impactSpeed: 12 }), '2026-11-01');

  it('is not answered by passes driven before it', () => {
    expect(decide([...before, failure], [], [resolved('f', 'accepted-explanation')])).toMatchObject({
      state: 'needs-evidence',
      reason: 'passes-before-failure',
      runsNeeded: 2,
    });
    expect(decide([...before, failure], [], [resolved('f', 'setup-fault')]).state).toBe('carried-forward');
  });

  it('is answered by two passes driven after it', () => {
    const after = [dated(run('a1', to), '2026-11-02'), dated(run('a2', to), '2026-11-02')];
    expect(decide([...before, failure, ...after], [], [resolved('f', 'accepted-explanation')]).state).toBe('carried-forward');
  });

  it('counts one pass after it as one more run to go', () => {
    const one = dated(run('a1', to), '2026-11-02');
    expect(decide([...before, failure, one], [], [resolved('f', 'accepted-explanation')])).toMatchObject({
      state: 'needs-evidence',
      reason: 'second-run-needed',
      runsNeeded: 1,
    });
  });
});

describe('new runs needed while a case is on hold', () => {
  it('does not drop because a run failed', () => {
    const before = decide([run('p1', from)]);
    const after = decide([run('p1', from), run('f', to, { impactSpeed: 12 })]);
    expect(before.runsNeeded).toBe(2);
    expect(after).toMatchObject({ state: 'on-hold', runsNeeded: 2 });
    expect(runsNeeded([after])).toBe(2);
  });

  it('is zero when the older pair returns once the failure is resolved', () => {
    expect(decide([run('p1', to), run('p2', to), run('f', to, { impactSpeed: 12 })])).toMatchObject({ state: 'on-hold', runsNeeded: 0 });
  });
});

describe('what an assumption must state', () => {
  const passes = [run('p1', from), run('p2', from)];
  const state = (a: Partial<Assumption>) => decide(passes, [assumption('EQ-1', a)]).state;

  it('is usable when it fixes every other AEB input', () => {
    expect(state({})).toBe('carried-forward-under-assumption');
  });

  it('is not usable when an AEB parameter is missing from its baseline', () => {
    expect(state({ baseline: { 'aeb.warn_lead_s': 2.0 } })).toBe('needs-evidence');
  });

  it('is not usable when an AEB component is missing or different', () => {
    expect(state({ baselineComponents: {} })).toBe('needs-evidence');
    expect(state({ baselineComponents: { 'aeb-ctrl': '3.9.0' } })).toBe('needs-evidence');
  });

  it('is not usable before it was approved', () => {
    expect(state({ approvedAt: '2027-01-01' })).toBe('needs-evidence');
  });
});

describe('a build from another branch', () => {
  it('keeps no evidence from the approval', () => {
    const branch = { ...to, lineage: 'branch-b' };
    const c = evaluateUpdate(input(from, branch, evidence({ runs: [run('p1', to), run('p2', to)] }))).cases.find((x) => x.caseId === CASE)!;
    expect(c).toMatchObject({ state: 'needs-evidence', reason: 'no-compatible-evidence' });
  });
});
