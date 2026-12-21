// A second implementation of the evidence rule, written from the rule text in
// docs/evidence-rule.md and sharing no code with src/engine. It is slow and
// literal on purpose: it tries every pair of runs against every way a pair can
// support a case. The differential test compares the two.

import type { EvaluateInput } from '../../src/engine/evaluate';
import type { CaseState, HoldReason, NeedsEvidenceReason, TestCase, TestRun } from '../../src/engine/types';

export interface Expected {
  state: CaseState;
  reason: NeedsEvidenceReason | HoldReason | null;
  runsNeeded: number;
}

const near = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b;

const isBicycle = (c: TestCase) => c.id.includes('bike-');
const isPedestrian = (c: TestCase) => c.id.includes('ped-');
const isVan = (c: TestCase) => c.id.startsWith('n1-');
const isUnderR131 = (c: TestCase) => c.id.startsWith('r131-');

/** Tables 1 and 2 of UN R131, read from the top: the first speed that is exceeded gives the limit. */
function heavyLimit(speed: number, c: TestCase): number {
  const steps = (...above: Array<[number, number]>) => above.find(([from]) => speed > from)?.[1] ?? 0;
  if (isPedestrian(c)) {
    if (speed > 60) return -1;
    return c.category === 'light-derived' ? steps([50, 46], [40, 35], [30, 24], [26, 11]) : steps([50, 49], [40, 39], [30, 29], [26, 18], [20, 13]);
  }
  if (speed > 100) return -1;
  if (c.category === 'light-derived') return steps([90, 71], [80, 60], [70, 49], [60, 37], [50, 25]);
  if (c.category === 'light-hydraulic') return steps([90, 82], [80, 71], [70, 61], [60, 50], [50, 40], [40, 28], [35, 15]);
  return steps([90, 54], [80, 42], [70, 28]);
}

/**
 * Paragraphs 5.2.1.4, 5.2.2.4 and 5.2.3.4: from 45 km/h every limit is a fixed step
 * above the passenger car's in running order; below that the bands are written out.
 */
function limit(speed: number, c: TestCase): number {
  if (isUnderR131(c)) return heavyLimit(speed, c);
  const maxMass = c.load === 'max-mass';
  if (speed > 60) return -1;
  if (speed > 42 || (isBicycle(c) && speed > 40)) {
    const car = speed > 55 ? 35 : speed > 50 ? 30 : speed > 45 ? 25 : 15;
    const bicycle = isBicycle(c) ? (speed > 45 ? 5 : 10) : 0;
    return car + bicycle + (isVan(c) && maxMass ? 5 : 0);
  }
  if (!maxMass) return 0;
  if (isBicycle(c)) {
    if (isVan(c)) return speed > 38 ? 25 : speed > 36 ? 15 : 0;
    return speed > 38 ? 10 : 0;
  }
  if (isVan(c)) return speed > 40 ? 15 : speed > 38 ? 10 : 0;
  return speed > 40 ? 10 : 0;
}

function passesEverything(run: TestRun, c: TestCase): boolean {
  const crossing = isBicycle(c) || isPedestrian(c);
  const speed = run.setup.subjectSpeed - (crossing ? 0 : (run.setup.targetSpeed ?? 0));
  if (run.impactSpeed > limit(speed, c)) return false;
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
  const crossing = isBicycle(c) || isPedestrian(c);
  const offset = crossing && !isUnderR131(c) ? 0.1 : 0.2;
  if (s.surface !== 'dry' || s.lateralOffsetM > offset || s.lateralOffsetM < -offset) return false;
  if (s.slopePercent > 1 || s.slopePercent < -1) return false;
  if (s.straightApproachS < 2 || s.ttcAtFunctionalStartS < 4) return false;
  return s.ambientC >= 0 && s.ambientC <= 45 && s.lightLux > (crossing ? 2000 : 1000) && s.fuelPercent >= 50;
}

export function referenceCase(input: EvaluateInput, caseId: string): Expected {
  const { approval, evidence, revision, access } = input;
  const c = approval.cases.find((x) => x.id === caseId)!;
  const target = revision.toBuild;

  const touchesAeb = (declared: { key: string; influences: string[] | null }[], key: string) => {
    const d = declared.find((x) => x.key === key);
        const group = isBicycle(c) ? 'bicycle' : isPedestrian(c) ? 'pedestrian' : 'car';
    return !d || d.influences === null || d.influences.some((f) => f === 'aeb' || f === `aeb.${group}`);
  };

  // Steps 1 and 2
  const runs = evidence.runs.filter((r) => {
    const build = evidence.builds.find((b) => b.id === r.buildId);
    return (
      target.lineage === approval.baselineLineage &&
      r.caseId === caseId &&
      r.vehicleVariant === approval.vehicleVariant &&
      r.testPlanRevision === approval.testPlanRevision &&
      build !== undefined &&
      build.lineage === approval.baselineLineage &&
      setupFits(r, c)
    );
  });
  const plain = (state: CaseState): Expected => ({ state, reason: null, runsNeeded: 0 });
  if (runs.some((r) => access.viewerCannotRead.has(r.source.ref))) return plain('evidence-restricted');
  if (runs.some((r) => access.appCannotRead.has(r.source.ref))) return plain('unable-to-verify');

  // Step 3
  const changedParameters = (r: TestRun) =>
    Object.keys({ ...r.parameterSnapshot, ...target.parameters }).filter(
      (k) => touchesAeb(input.parameters, k) && !near(r.parameterSnapshot[k], target.parameters[k]),
    );
  // Versions that statements in force join, directly or over others, form one family.
  const family = (component: string, version: string | undefined) => {
    const members = new Set([version]);
    const said = (evidence.statements ?? []).filter(
      (s) => s.component === component && s.approvedAt <= input.asOf && (s.withdrawnAt === undefined || s.withdrawnAt > input.asOf),
    );
    for (let round = 0; round < said.length; round++) for (const s of said) if (members.has(s.from) || members.has(s.to)) members.add(s.from).add(s.to);
    return members;
  };
  const changedComponents = (r: TestRun) =>
    Object.keys({ ...r.componentSnapshot, ...target.components }).filter(
      (k) => touchesAeb(input.components, k) && !family(k, r.componentSnapshot[k]).has(target.components[k]),
    );
  const onNewValues = (r: TestRun) => changedParameters(r).length + changedComponents(r).length === 0;

  const good = (r: TestRun) => passesEverything(r, c);
  const place = (r: TestRun) => evidence.runs.indexOf(r);
  const answerTo = (r: TestRun) => evidence.resolutions.filter((x) => x.evidenceId === r.id).map((x) => x.kind).pop();

  const assumptions = evidence.assumptions.filter(
    (a) =>
      a.caseIds.includes(caseId) &&
      a.approvedAt <= input.asOf &&
      !(a.withdrawnAt !== undefined && a.withdrawnAt <= input.asOf) &&
      !(a.expiresAt !== undefined && a.expiresAt < input.asOf),
  );
  const states = (a: (typeof assumptions)[number]) => {
    for (const k of Object.keys({ ...target.parameters, ...a.baseline })) {
      if (k === a.parameter) continue;
      if (!(k in a.baseline) && !touchesAeb(input.parameters, k)) continue;
      if (!(k in a.baseline) || !near(a.baseline[k], target.parameters[k])) return false;
    }
    for (const k of Object.keys({ ...target.components, ...a.baselineComponents })) {
      if (!(k in a.baselineComponents) && !touchesAeb(input.components, k)) continue;
      if (!(k in a.baselineComponents) || !family(k, a.baselineComponents[k]).has(target.components[k])) return false;
    }
    return true;
  };
  const between = (a: (typeof assumptions)[number], v: unknown) => typeof v === 'number' && v >= a.lo - 1e-9 && v <= a.hi + 1e-9;
  const covers = (a: (typeof assumptions)[number], r: TestRun) => {
    if (onNewValues(r)) return true;
    const p = changedParameters(r);
    if (changedComponents(r).length > 0 || p.length !== 1 || p[0] !== a.parameter) return false;
    return between(a, r.parameterSnapshot[a.parameter]) && between(a, target.parameters[a.parameter]) && states(a);
  };

  type Answer = 'none' | 'setup-fault' | 'accepted-explanation';
  /** Steps 4 to 8 for a given reading of which failures are resolved. */
  const judge = (answered: (r: TestRun) => Answer, oneRepeatOnly: boolean): { state: CaseState; reason: Expected['reason'] } => {
    const troubled = (group: TestRun[]): HoldReason | null => {
      const failed = group.filter((r) => !good(r));
      if (failed.some((r) => answered(r) === 'none')) return 'unresolved-failure';
      return oneRepeatOnly && failed.length > 1 ? 'failed-twice' : null;
    };
    const counting = (group: TestRun[]) => {
      const blockers = group.filter((r) => !good(r) && answered(r) === 'accepted-explanation');
      return group.filter(
        (r) =>
          good(r) &&
          answerTo(r) === undefined &&
          !blockers.some((f) => r.date < f.date || (r.date === f.date && place(r) < place(f))),
      );
    };

    const here = runs.filter(onNewValues);
    const trouble = troubled(here);
    if (trouble) return { state: 'on-hold', reason: trouble };
    if (counting(here).length >= 2) return { state: 'carried-forward', reason: null };

    const failedHere = here.some((r) => !good(r));
    const groups = assumptions.map((a) => ({ a, group: runs.filter((r) => covers(a, r)) }));
    if (!failedHere) {
      const paired = groups.filter(({ group }) => counting(group).length >= 2);
      if (paired.some(({ group }) => troubled(group) === null)) return { state: 'carried-forward-under-assumption', reason: null };
      const first = paired.sort((x, y) => (x.a.id < y.a.id ? -1 : 1))[0];
      if (first) return { state: 'on-hold', reason: troubled(first.group) };
    }

    const why = (r: TestRun): NeedsEvidenceReason => {
      if (onNewValues(r)) return counting(here).includes(r) ? 'second-run-needed' : 'passes-before-failure';
      if (changedComponents(r).length > 0) return 'component-changed';
      if (changedParameters(r).length > 1) return 'multiple-parameters-changed';
      const named = groups.filter(({ a }) => a.parameter === changedParameters(r)[0]);
      if (named.length === 0) return 'no-assumption-for-case';
      const covering = named.filter(({ a }) => covers(a, r));
      if (covering.length > 0) {
        if (failedHere) return 'failed-on-new-values';
        const alive = covering.filter(({ group }) => counting(group).includes(r));
        if (alive.some(({ group }) => troubled(group) === null)) return 'second-run-needed';
        return alive.length > 0 ? 'assumption-has-failures' : 'passes-before-failure';
      }
      const outside = named.some(
        ({ a }) => !between(a, r.parameterSnapshot[a.parameter]) || !between(a, target.parameters[a.parameter]),
      );
      return outside ? 'outside-assumption-range' : 'assumption-baseline-mismatch';
    };
    const found = new Set(runs.filter((r) => good(r) && answerTo(r) === undefined).map(why));
    const order: NeedsEvidenceReason[] = [
      'second-run-needed',
      'passes-before-failure',
      'failed-on-new-values',
      'assumption-has-failures',
      'outside-assumption-range',
      'assumption-baseline-mismatch',
      'no-assumption-for-case',
      'multiple-parameters-changed',
      'component-changed',
    ];
    return { state: 'needs-evidence', reason: order.find((x) => found.has(x)) ?? 'no-compatible-evidence' };
  };

  const verdict = judge((r) => answerTo(r) ?? 'none', true);
  const later = verdict.state === 'on-hold' ? judge((r) => answerTo(r) ?? 'setup-fault', false) : verdict;
  const runsNeeded = later.state !== 'needs-evidence' ? 0 : later.reason === 'second-run-needed' ? 1 : 2;
  return { ...verdict, runsNeeded };
}
