import { describe, expect, it } from 'vitest';
import { evaluateUpdate } from '../../src/engine/evaluate';
import type { CaseResult, UpdateResult } from '../../src/engine/types';
import { assumption, build, evidence, input, run } from '../helpers';

const caseOf = (r: UpdateResult, id: string): CaseResult => {
  const found = r.cases.find((c) => c.caseId === id);
  if (!found) throw new Error(`no result for ${id}`);
  return found;
};

describe('exact carry-forward', () => {
  it('carries a case forward on two passing runs with no differences', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'ivi.theme': 'light' });
    const r = evaluateUpdate(input(b0, b1, evidence({ runs: [run('r1', b0), run('r2', b0)] })));
    const c = caseOf(r, 'stat-mm-40');
    expect(c.state).toBe('carried-forward');
    expect(c.citedEvidence).toEqual(['r1', 'r2']);
  });

  it('never closes a case on one passing run', () => {
    const b0 = build('B0');
    const b1 = build('B1');
    const r = evaluateUpdate(input(b0, b1, evidence({ runs: [run('r1', b0)] })));
    const c = caseOf(r, 'stat-mm-40');
    expect(c.state).toBe('needs-evidence');
    expect(c.reason).toBe('second-run-needed');
    // The run that is there is named, so the page and the dossier can say why one more is enough.
    expect(c.citedEvidence).toEqual(['r1']);
  });

  it('accepts an eligible passed test report in place of a pair', () => {
    const b0 = build('B0');
    const b1 = build('B1');
    const report = { id: 'TS-1', caseId: 'stat-mm-40', buildId: 'B0', vehicleVariant: 'V1', testPlanRevision: 'TP-3', passed: true, date: '2026-06-02', source: { ref: 'TS-REPORT-1' } };
    const r = evaluateUpdate(input(b0, b1, evidence({ reports: [report] })));
    const c = caseOf(r, 'stat-mm-40');
    expect(c.state).toBe('carried-forward');
    expect(c.citedEvidence).toEqual(['TS-1']);
  });
});

describe('checks are all required', () => {
  it('treats a run inside the impact limit that misses the warning timing as a failure', () => {
    const b0 = build('B0');
    const b1 = build('B1');
    const runs = [run('r1', b0), run('r2', b0, { failing: ['warning-timing'] })];
    const c = caseOf(evaluateUpdate(input(b0, b1, evidence({ runs }))), 'stat-mm-40');
    expect(c.state).toBe('on-hold');
    expect(c.citedEvidence).toEqual(['r2']);
  });

  it('fails a run whose impact speed exceeds the limit for its closing speed', () => {
    const b0 = build('B0');
    const runs = [run('r1', b0, { caseId: 'stat-mm-60', impactSpeed: 36 })];
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs }))), 'stat-mm-60');
    expect(c.state).toBe('on-hold');
  });

  it('judges the running-order 42 km/h case on its own row, not the 40 km/h row', () => {
    const b0 = build('B0');
    // 41 km/h reads the 42 row: 0 in running order, so a 5 km/h impact fails.
    const runs = [run('r1', b0, { caseId: 'stat-ro-42', impactSpeed: 5, setup: { subjectSpeed: 41 } })];
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs }))), 'stat-ro-42');
    expect(c.state).toBe('on-hold');
  });

  it('accepts the 10 km/h maximum-mass allowance at 42 km/h closing speed only where it applies', () => {
    const b0 = build('B0');
    // A moving-target run at 60 against 18 closes at 42: 10 allowed at maximum mass.
    const runs = [
      run('r1', b0, { caseId: 'mov-mm-60', impactSpeed: 8, setup: { subjectSpeed: 60, targetSpeed: 18 } }),
      run('r2', b0, { caseId: 'mov-mm-60', impactSpeed: 0 }),
    ];
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs }))), 'mov-mm-60');
    expect(c.state).toBe('carried-forward');
  });
});

describe('compatible evidence', () => {
  it('sets aside a pair on another variant or test-plan revision', () => {
    const b0 = build('B0');
    const runs = [run('r1', b0, { variant: 'V2' }), run('r2', b0, { testPlan: 'TP-2' })];
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs }))), 'stat-mm-40');
    expect(c.state).toBe('needs-evidence');
    expect(c.reason).toBe('no-compatible-evidence');
    expect(c.history.map((h) => h.reason)).toEqual(['other-variant', 'other-test-plan']);
  });

  it('sets aside runs on another lineage', () => {
    const b0 = build('B0');
    const branch = build('BX', {}, {}, 'feature-x');
    const runs = [run('r1', branch), run('r2', branch)];
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs, builds: [branch] }))), 'stat-mm-40');
    expect(c.state).toBe('needs-evidence');
    expect(c.history.map((h) => h.reason)).toEqual(['other-lineage', 'other-lineage']);
  });

  it('never invents evidence from runs under different conditions', () => {
    const b10 = build('B10', { 'aeb.ttc_brake_s': 1.0 });
    const b12 = build('B12', { 'aeb.ttc_brake_s': 1.2 });
    // Dry at 1.0 s and wet at 1.2 s: neither a wet result nor a second 1.0 s result exists.
    const runs = [run('dry', b10), run('wet', b12, { setup: { surface: 'wet' } })];
    const c = caseOf(evaluateUpdate(input(b12, b10, evidence({ runs, builds: [b10, b12] }))), 'stat-mm-40');
    expect(c.state).toBe('needs-evidence');
    expect(c.reason).toBe('second-run-needed');
    expect(c.history).toEqual([{ id: 'wet', kind: 'run', reason: 'setup-outside-conditions' }]);
  });

  it('sets aside a run whose measured speed is outside the tolerance', () => {
    const b0 = build('B0');
    const runs = [run('r1', b0, { setup: { subjectSpeed: 40.5 } }), run('r2', b0)];
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs }))), 'stat-mm-40');
    expect(c.state).toBe('needs-evidence');
    expect(c.history.map((h) => h.id)).toEqual(['r1']);
  });
});

describe('failures and resolutions', () => {
  it('puts a case on hold when a same-input run failed, whatever passes exist', () => {
    const b0 = build('B0');
    const runs = [run('p1', b0), run('p2', b0), run('f1', b0, { failing: ['braking-demand'] })];
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs }))), 'stat-mm-40');
    expect(c.state).toBe('on-hold');
    expect(c.citedEvidence).toEqual(['f1']);
  });

  it('releases the hold after a documented resolution when an accepted pair remains', () => {
    const b0 = build('B0');
    const runs = [run('p1', b0), run('p2', b0), run('f1', b0, { failing: ['braking-demand'] })];
    const resolutions = [{ id: 'RES-1', evidenceId: 'f1', kind: 'setup-fault' as const, technicalServiceRef: 'TS-2026-014', note: 'Target misaligned', reviewer: 'Lead', resolvedAt: '2026-06-03' }];
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs, resolutions }))), 'stat-mm-40');
    expect(c.state).toBe('carried-forward');
    expect(c.citedEvidence).toEqual(['p1', 'p2']);
  });

  it('keeps a failure on a different input as history, not a hold', () => {
    const old = build('B-old', { 'aeb.ttc_brake_s': 1.3 });
    const b0 = build('B0');
    const runs = [run('f-old', old, { failing: ['impact-speed'], impactSpeed: 12 }), run('p1', b0), run('p2', b0)];
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs, builds: [old] }))), 'stat-mm-40');
    expect(c.state).toBe('carried-forward');
  });

  it('holds on a failed eligible report for the same input', () => {
    const b0 = build('B0');
    const report = { id: 'TS-F', caseId: 'stat-mm-40', buildId: 'B0', vehicleVariant: 'V1', testPlanRevision: 'TP-3', passed: false, date: '2026-06-02', source: { ref: 'TS-F' } };
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs: [run('p1', b0), run('p2', b0)], reports: [report] }))), 'stat-mm-40');
    expect(c.state).toBe('on-hold');
    expect(c.citedEvidence).toEqual(['TS-F']);
  });
});

describe('equivalence assumptions', () => {
  it('carries forward under an assumption that names the case and contains both values', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'aeb.ttc_brake_s': 1.1 });
    const c = caseOf(evaluateUpdate(input(b0, b1, evidence({ runs: [run('r1', b0), run('r2', b0)], assumptions: [assumption('EQ-1')] }))), 'stat-mm-40');
    expect(c.state).toBe('carried-forward-under-assumption');
    expect(c.assumptionId).toBe('EQ-1');
    expect(c.citedEvidence).toEqual(['r1', 'r2']);
  });

  it('never carries a moving-target case on an assumption that names stationary cases', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'aeb.ttc_brake_s': 1.1 });
    const runs = [run('r1', b0, { caseId: 'mov-mm-30' }), run('r2', b0, { caseId: 'mov-mm-30' })];
    const c = caseOf(evaluateUpdate(input(b0, b1, evidence({ runs, assumptions: [assumption('EQ-1')] }))), 'mov-mm-30');
    expect(c.state).toBe('needs-evidence');
    expect(c.reason).toBe('no-assumption-for-case');
  });

  it('needs evidence when the new value is outside the assumption range', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'aeb.ttc_brake_s': 0.9 });
    const c = caseOf(evaluateUpdate(input(b0, b1, evidence({ runs: [run('r1', b0), run('r2', b0)], assumptions: [assumption('EQ-1')] }))), 'stat-mm-40');
    expect(c.state).toBe('needs-evidence');
    expect(c.reason).toBe('outside-assumption-range');
  });

  it('never combines two assumptions, each made with the other parameter fixed', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.2 });
    const a = assumption('EQ-P', { baseline: { 'aeb.warn_lead_s': 2.0, 'aeb.max_speed_kph': 60 } });
    const b = assumption('EQ-Q', { parameter: 'aeb.warn_lead_s', lo: 1.8, hi: 2.4, baseline: { 'aeb.ttc_brake_s': 1.2, 'aeb.max_speed_kph': 60 } });
    const c = caseOf(evaluateUpdate(input(b0, b1, evidence({ runs: [run('r1', b0), run('r2', b0)], assumptions: [a, b] }))), 'stat-mm-40');
    expect(c.state).toBe('needs-evidence');
    expect(c.reason).toBe('multiple-parameters-changed');
  });

  it('needs evidence when another influencing parameter differs from the assumption baseline', () => {
    const b0 = build('B0', { 'aeb.warn_lead_s': 2.5 });
    const b1 = build('B1', { 'aeb.ttc_brake_s': 1.1, 'aeb.warn_lead_s': 2.5 });
    const c = caseOf(evaluateUpdate(input(b0, b1, evidence({ runs: [run('r1', b0), run('r2', b0)], assumptions: [assumption('EQ-1')] }))), 'stat-mm-40');
    expect(c.state).toBe('needs-evidence');
    expect(c.reason).toBe('assumption-baseline-mismatch');
  });

  it('ignores a withdrawn or expired assumption', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'aeb.ttc_brake_s': 1.1 });
    const ev = (a: ReturnType<typeof assumption>) => evidence({ runs: [run('r1', b0), run('r2', b0)], assumptions: [a] });
    const withdrawn = caseOf(evaluateUpdate(input(b0, b1, ev(assumption('EQ-1', { withdrawnAt: '2026-11-01' })))), 'stat-mm-40');
    const expired = caseOf(evaluateUpdate(input(b0, b1, ev(assumption('EQ-1', { expiresAt: '2026-11-30' })))), 'stat-mm-40');
    expect(withdrawn.reason).toBe('no-assumption-for-case');
    expect(expired.reason).toBe('no-assumption-for-case');
  });
});

describe('influence declarations', () => {
  it('treats an untagged changed parameter as influencing AEB', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'misc.untagged': 2 });
    const r = evaluateUpdate(input(b0, b1, evidence({ runs: [run('r1', b0), run('r2', b0)] })));
    expect(r.noImpactIdentified).toBe(false);
    expect(caseOf(r, 'stat-mm-40').state).toBe('needs-evidence');
  });

  it('identifies no impact when only infotainment changed', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'ivi.theme': 'light' }, { 'ivi-app': '9.1.0' });
    const r = evaluateUpdate(input(b0, b1, evidence({ runs: [run('r1', b0), run('r2', b0)] })));
    expect(r.noImpactIdentified).toBe(true);
    expect(r.changedParameters).toEqual(['ivi.theme']);
    expect(r.changedComponents).toEqual(['ivi-app']);
  });

  it('needs evidence when an AEB component changed', () => {
    const b0 = build('B0');
    const b1 = build('B1', {}, { 'aeb-ctrl': '4.2.0' });
    const c = caseOf(evaluateUpdate(input(b0, b1, evidence({ runs: [run('r1', b0), run('r2', b0)] }))), 'stat-mm-40');
    expect(c.state).toBe('needs-evidence');
    expect(c.reason).toBe('component-changed');
  });

  it('flags a change to a parameter that bounds activation', () => {
    const b0 = build('B0');
    const b1 = build('B1', { 'aeb.max_speed_kph': 80 });
    expect(evaluateUpdate(input(b0, b1, evidence({}))).activationRangeChanged).toBe(true);
  });
});

describe('access', () => {
  it('gates the whole case when the viewer cannot read a failed run, so no older pass shows as support', () => {
    const b0 = build('B0');
    const runs = [run('p1', b0), run('p2', b0), run('f1', b0, { failing: ['warning-modes'], ref: 'LAB-SECRET' })];
    const access = { appCannotRead: new Set<string>(), viewerCannotRead: new Set(['LAB-SECRET']) };
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs }), access)), 'stat-mm-40');
    expect(c.state).toBe('evidence-restricted');
    expect(c.citedEvidence).toEqual([]);
    expect(c.considered).toEqual([]);
    expect(c.history).toEqual([]);
  });

  it('marks a case unable to verify when the app cannot read a source', () => {
    const b0 = build('B0');
    const runs = [run('p1', b0), run('p2', b0, { ref: 'LAB-GONE' })];
    const access = { appCannotRead: new Set(['LAB-GONE']), viewerCannotRead: new Set<string>() };
    const c = caseOf(evaluateUpdate(input(b0, b0, evidence({ runs }), access)), 'stat-mm-40');
    expect(c.state).toBe('unable-to-verify');
  });
});

describe('update summary', () => {
  it('counts every modeled case exactly once', () => {
    const b0 = build('B0');
    const r = evaluateUpdate(input(b0, b0, evidence({ runs: [run('r1', b0), run('r2', b0)] })));
    expect(r.cases).toHaveLength(10);
    const total = Object.values(r.counts).reduce((a, b) => a + b, 0);
    expect(total).toBe(10);
    expect(r.counts['carried-forward']).toBe(1);
    expect(r.counts['needs-evidence']).toBe(9);
  });
});
