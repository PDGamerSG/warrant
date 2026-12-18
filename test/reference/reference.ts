// A second implementation of the evidence rule, written from the rule text in
// docs/evidence-rule.md and sharing no code with src/engine. It is slow and
// literal on purpose: it tries every pair of runs against every way a pair can
// support a case. The differential test compares the two.

import type { EvaluateInput } from '../../src/engine/evaluate';
import type { CaseState, NeedsEvidenceReason, TestCase, TestRun } from '../../src/engine/types';

export interface Expected {
  state: CaseState;
  reason: NeedsEvidenceReason | null;
}

const near = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b;

/** Paragraph 5.2.1.4, written out as bands of closing speed. */
function limit(closing: number, maxMass: boolean): number {
  if (closing <= 40) return 0;
  if (closing <= 42) return maxMass ? 10 : 0;
  if (closing <= 45) return 15;
  if (closing <= 50) return 25;
  if (closing <= 55) return 30;
  if (closing <= 60) return 35;
  return -1;
}

function passesEverything(run: TestRun, c: TestCase): boolean {
  const closing = run.setup.subjectSpeed - (run.setup.targetSpeed ?? 0);
  if (run.impactSpeed > limit(closing, c.load === 'max-mass')) return false;
  for (const check of c.checks) {
    if (check === 'impact-speed') continue;
    if (!run.checks.some((r) => r.check === check && r.passed)) return false;
  }
  return true;
}

function setupFits(run: TestRun, c: TestCase): boolean {
  const s = run.setup;
  const tooSlow = s.subjectSpeed < c.subjectSpeed.nominal - c.subjectSpeed.minus - 1e-6;
  const tooFast = s.subjectSpeed > c.subjectSpeed.nominal + c.subjectSpeed.plus + 1e-6;
  if (tooSlow || tooFast || s.load !== c.load) return false;
  if (c.targetSpeed === null && (s.targetSpeed ?? 0) !== 0) return false;
  if (c.targetSpeed !== null) {
    if (s.targetSpeed === null) return false;
    if (s.targetSpeed > c.targetSpeed.nominal + c.targetSpeed.plus + 1e-6) return false;
    if (s.targetSpeed < c.targetSpeed.nominal - c.targetSpeed.minus - 1e-6) return false;
  }
  if (s.surface !== 'dry' || s.lateralOffsetM > 0.2 || s.lateralOffsetM < -0.2) return false;
  if (s.slopePercent > 1 || s.slopePercent < -1) return false;
  if (s.straightApproachS < 2 || s.ttcAtFunctionalStartS < 4) return false;
  return s.ambientC >= 0 && s.ambientC <= 45 && s.lightLux > 1000 && s.fuelPercent >= 50;
}

export function referenceCase(input: EvaluateInput, caseId: string): Expected {
  const { approval, evidence, revision, access } = input;
  const c = approval.cases.find((x) => x.id === caseId)!;
  const target = revision.toBuild;

  const touchesAeb = (declared: { key: string; influences: string[] | null }[], key: string) => {
    const d = declared.find((x) => x.key === key);
    return !d || d.influences === null || d.influences.indexOf('aeb') >= 0;
  };

  const runs = evidence.runs.filter((r) => {
    const build = evidence.builds.find((b) => b.id === r.buildId);
    return (
      r.caseId === caseId &&
      r.vehicleVariant === approval.vehicleVariant &&
      r.testPlanRevision === approval.testPlanRevision &&
      build !== undefined &&
      build.lineage === approval.baselineLineage &&
      setupFits(r, c)
    );
  });

  if (runs.some((r) => access.viewerCannotRead.has(r.source.ref))) return { state: 'evidence-restricted', reason: null };
  if (runs.some((r) => access.appCannotRead.has(r.source.ref))) return { state: 'unable-to-verify', reason: null };

  const changedParameters = (r: TestRun) =>
    Object.keys({ ...r.parameterSnapshot, ...target.parameters }).filter(
      (k) => touchesAeb(input.parameters, k) && !near(r.parameterSnapshot[k], target.parameters[k]),
    );
  const changedComponents = (r: TestRun) =>
    Object.keys({ ...r.componentSnapshot, ...target.components }).filter(
      (k) => touchesAeb(input.components, k) && r.componentSnapshot[k] !== target.components[k],
    );
  const identical = (r: TestRun) => changedParameters(r).length + changedComponents(r).length === 0;

  const open = runs.filter((r) => !evidence.resolutions.some((x) => x.evidenceId === r.id));
  if (open.some((r) => identical(r) && !passesEverything(r, c))) return { state: 'on-hold', reason: null };
  const good = open.filter((r) => passesEverything(r, c));

  const anyPair = (ok: (r: TestRun) => boolean) =>
    good.some((a, i) => good.some((b, j) => i < j && ok(a) && ok(b)));
  if (anyPair(identical)) return { state: 'carried-forward', reason: null };

  const usable = evidence.assumptions.filter(
    (a) =>
      a.caseIds.includes(caseId) &&
      !(a.withdrawnAt !== undefined && a.withdrawnAt <= input.asOf) &&
      !(a.expiresAt !== undefined && a.expiresAt < input.asOf),
  );
  const covers = (a: (typeof usable)[number], r: TestRun) => {
    if (identical(r)) return true;
    const p = changedParameters(r);
    if (changedComponents(r).length > 0 || p.length !== 1 || p[0] !== a.parameter) return false;
    const values = [r.parameterSnapshot[a.parameter], target.parameters[a.parameter]];
    if (!values.every((v) => typeof v === 'number' && v >= a.lo - 1e-9 && v <= a.hi + 1e-9)) return false;
    return Object.keys(a.baseline).every((k) => k === a.parameter || near(a.baseline[k], target.parameters[k]));
  };
  if (usable.some((a) => anyPair((r) => covers(a, r)))) return { state: 'carried-forward-under-assumption', reason: null };

  // The first reason that applies to any passing run, in the order the rule lists them.
  const is = (test: (r: TestRun) => boolean) => good.some(test);
  const single = (r: TestRun) => changedComponents(r).length === 0 && changedParameters(r).length === 1;
  const naming = (r: TestRun) => usable.filter((a) => a.parameter === changedParameters(r)[0]);
  const outside = (r: TestRun) =>
    naming(r).some((a) =>
      [r.parameterSnapshot[a.parameter], target.parameters[a.parameter]].some(
        (v) => typeof v !== 'number' || v < a.lo - 1e-9 || v > a.hi + 1e-9,
      ),
    );
  const coveredAlone = (r: TestRun) => identical(r) || (single(r) && naming(r).some((a) => covers(a, r)));

  let reason: NeedsEvidenceReason = 'no-compatible-evidence';
  if (is(coveredAlone)) reason = 'second-run-needed';
  else if (is((r) => single(r) && outside(r))) reason = 'outside-assumption-range';
  else if (is((r) => single(r) && naming(r).length > 0)) reason = 'assumption-baseline-mismatch';
  else if (is((r) => single(r) && naming(r).length === 0)) reason = 'no-assumption-for-case';
  else if (is((r) => changedComponents(r).length === 0 && changedParameters(r).length > 1)) reason = 'multiple-parameters-changed';
  else if (is((r) => changedComponents(r).length > 0)) reason = 'component-changed';
  return { state: 'needs-evidence', reason };
}
