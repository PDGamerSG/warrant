import { describe, expect, it } from 'vitest';
import { evaluateUpdate, type EvaluateInput } from '../../src/engine/evaluate';
import type { Resolution, TestRun } from '../../src/engine/types';
import { exampleFailedRow, parseRunRows } from '../../src/evidence/run-row';
import { MODELED_CASES } from '../../src/engine/regulation';
import { NO_STORED_EVIDENCE as NONE } from '../../src/approvals/catalog';
import { SAMPLE_APPROVAL, sampleInput } from '../../src/sample/aeb-sample';
import { toCaseDetails } from '../../src/view/case-detail';
import { build, evidence, input, run } from '../helpers';

function failedRunOnTarget(): TestRun {
  const target = sampleInput('U-102').revision.toBuild;
  const parsed = parseRunRows(
    exampleFailedRow({
      buildId: target.id,
      date: '2026-12-01',
      vehicleVariant: SAMPLE_APPROVAL.vehicleVariant,
      testPlanRevision: SAMPLE_APPROVAL.testPlanRevision,
    }),
    { cases: MODELED_CASES, builds: [target], today: '2026-12-01' },
  );
  if (!parsed.ok) throw new Error(parsed.errors.join(' '));
  return parsed.runs[0]!;
}

const RESOLUTION: Resolution = {
  id: 'res-SAMPLE-LAB-0101',
  evidenceId: 'run-SAMPLE-LAB-0101',
  kind: 'setup-fault', technicalServiceRef: 'TS-2026-014',
  note: 'Soft target shifted before the run.',
  reviewer: 'account-7',
  resolvedAt: '2026-12-01T10:15:00.000Z',
};

const detailsOf = (input: EvaluateInput) => toCaseDetails(evaluateUpdate(input), input);

describe('evidence drawer', () => {
  it('shows the cited runs, each check, the values compared and the assumption used', () => {
    const d = detailsOf(sampleInput('U-102', {}, NONE))['stat-mm-40']!;
    expect(d).toMatchObject({ stateLabel: 'Still counts, by assumption', restricted: false, thirdAttempt: null, resolvable: [] });
    expect(d.paragraphs).toEqual(['5.2.1', '5.2.1.4', '6.4', '6.10']);
    const supports = d.evidence.filter((e) => e.role === 'supports');
    expect(supports).toHaveLength(2);
    expect(supports[0]!.differences).toEqual([{ key: 'aeb.ttc_brake_s', label: 'Brake threshold', evidence: '1.2 s', target: '1.1 s' }]);
    expect(supports[0]!.checks.map((c) => [c.label, c.passed])).toEqual([
      ['Impact speed', true],
      ['Collision warning at least 0.8 s before emergency braking', true],
      ['Warning in at least two modes', true],
      ['Emergency braking demand at least 5.0 m/s²', true],
      ['Activation across 10–60 km/h', true],
    ]);
    expect(supports[0]!.checks[0]!.detail).toBe('0 km/h measured, limit 0 km/h');
    expect(d.assumption).toMatchObject({ id: 'EQ-1', parameter: 'Brake threshold', range: '1–1.2 s', approvedAt: '2026-08-20' });
    expect(d.assumption?.basis).toMatch(/CS-14/);
  });

  it('puts the failed run first when it holds the test, and offers the resolution', () => {
    const d = detailsOf(sampleInput('U-102', {}, { ...NONE, runs: [failedRunOnTarget()] }))['stat-mm-40']!;
    expect(d.stateLabel).toBe('On hold');
    const [first, ...rest] = d.evidence;
    expect(first).toMatchObject({ id: 'run-SAMPLE-LAB-0101', role: 'holds', passed: false, resolved: false, note: 'Driven on the same braking values as the new software.' });
    expect(first!.checks[0]).toMatchObject({ label: 'Impact speed', passed: false, detail: '12 km/h measured, limit 0 km/h' });
    expect(rest.filter((e) => e.passed)).toHaveLength(2);
    expect(d.thirdAttempt).toMatchObject({ sameInputFailed: 1, sameInputPassed: 0 });
    expect(d.thirdAttempt?.rule).toMatch(/third attempt/);
    expect(d.resolvable).toEqual([{ runId: 'run-SAMPLE-LAB-0101', ref: 'SAMPLE-LAB-0101' }]);
  });

  it('lists the resolution history once a failed run is resolved', () => {
    const d = detailsOf(sampleInput('U-102', {}, { ...NONE, runs: [failedRunOnTarget()], resolutions: [RESOLUTION] }))['stat-mm-40']!;
    expect(d.stateLabel).toBe('Needs new runs');
    expect(d.resolutions).toEqual([
      {
        id: 'res-SAMPLE-LAB-0101',
        ref: 'SAMPLE-LAB-0101',
        kindLabel: 'Test-setup fault',
        technicalServiceRef: 'TS-2026-014',
        note: 'Soft target shifted before the run.',
        reviewer: 'account-7',
        resolvedAt: '2026-12-01 10:15 UTC',
      },
    ]);
    const failed = d.evidence.find((e) => e.id === 'run-SAMPLE-LAB-0101');
    expect(failed).toMatchObject({ role: 'considered', resolved: true });
    expect(d.resolvable).toEqual([]);
  });

  it('shows evidence set aside before the checks with its reason', () => {
    const other = { ...failedRunOnTarget(), id: 'run-OTHER', vehicleVariant: 'Sample estate', source: { ref: 'OTHER' } };
    const d = detailsOf(sampleInput('U-102', {}, { ...NONE, runs: [other] }))['stat-mm-40']!;
    expect(d.evidence.at(-1)).toMatchObject({
      id: 'run-OTHER',
      role: 'set-aside',
      note: 'Another vehicle variant; kept as history, never counted.',
    });
  });

  it('reveals nothing for a test the viewer cannot fully read', () => {
    const input = sampleInput('U-102', {}, { ...NONE, runs: [failedRunOnTarget()], resolutions: [RESOLUTION] });
    const restricted = { ...input, access: { appCannotRead: new Set<string>(), viewerCannotRead: new Set(['SAMPLE-LAB-0101']) } };
    const d = detailsOf(restricted)['stat-mm-40']!;
    expect(d).toMatchObject({ restricted: true, evidence: [], resolutions: [], resolvable: [], thirdAttempt: null });
    expect(d.assumption).toBeUndefined();
  });
});

describe('recording the cause of a failure', () => {
  const [from, to] = [build('B0'), build('B1', { 'aeb.ttc_brake_s': 1.1 })];
  const failed = (id: string) => run(id, to, { impactSpeed: 12 });
  const detail = (...runs: ReturnType<typeof run>[]) => {
    const given = input(from, to, evidence({ runs }));
    return toCaseDetails(evaluateUpdate(given), given)['stat-mm-40']!;
  };

  it('ends the hold of one failure, but not of two that count together', () => {
    expect(detail(failed('f1'))).toMatchObject({ state: 'on-hold', holdStays: false, resolvable: [{ runId: 'f1' }] });
    expect(detail(failed('f1'), failed('f2'))).toMatchObject({ state: 'on-hold', holdStays: true });
    expect(detail(run('p1', to), run('p2', to)).holdStays).toBe(false);
  });
});
