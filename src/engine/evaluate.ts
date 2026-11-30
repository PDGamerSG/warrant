// The evidence rule: for one update revision, decide per R152 case whether the
// existing approval evidence still supports the target build.
// Pure and deterministic: same input, same output.

import { closingSpeed, impactSpeedLimit } from './regulation';
import {
  AEB,
  type AccessView,
  type Approval,
  type Assumption,
  type Build,
  type CaseResult,
  type CaseState,
  type CheckId,
  type ComponentDef,
  type Difference,
  type EvidenceSet,
  type IncompatibleReason,
  type NeedsEvidenceReason,
  type ParameterDef,
  type ParamValue,
  type TestCase,
  type TestReport,
  type TestRun,
  type UpdateResult,
  type UpdateRevision,
} from './types';

export interface EvaluateInput {
  approval: Approval;
  parameters: ParameterDef[];
  components: ComponentDef[];
  revision: UpdateRevision;
  evidence: EvidenceSet;
  access: AccessView;
  /** ISO date used to decide whether assumptions are active. */
  asOf: string;
}

const EPS = 1e-9;

interface Entry {
  id: string;
  kind: 'run' | 'report';
  passed: boolean;
  diff: Difference;
  resolved: boolean;
  sourceRef: string;
  /** Parameter values the evidence was produced with. */
  params: Record<string, ParamValue>;
}

const STATES: CaseState[] = [
  'carried-forward',
  'carried-forward-under-assumption',
  'needs-evidence',
  'on-hold',
  'evidence-restricted',
  'unable-to-verify',
];

/** Reasons in the order the first failing reason is chosen. */
const REASON_ORDER: NeedsEvidenceReason[] = [
  'second-run-needed',
  'outside-assumption-range',
  'assumption-baseline-mismatch',
  'no-assumption-for-case',
  'multiple-parameters-changed',
  'component-changed',
  'no-compatible-evidence',
];

export function evaluateUpdate(input: EvaluateInput): UpdateResult {
  const { revision, approval } = input;
  const influences = influenceLookup(input.parameters, input.components);
  const target = revision.toBuild;

  const changedParameters = changedKeys(revision.fromBuild.parameters, target.parameters);
  const changedComponents = changedKeys(revision.fromBuild.components, target.components);
  const noImpactIdentified =
    !changedParameters.some(influences.parameter) && !changedComponents.some(influences.component);
  const activationRangeChanged = changedParameters.some(
    (k) => input.parameters.find((p) => p.key === k)?.boundsActivation === true,
  );

  const cases = approval.cases.map((c) => evaluateCase(c, input, influences));
  const counts = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<CaseState, number>;
  for (const c of cases) counts[c.state] += 1;

  return {
    updateId: revision.updateId,
    revision: revision.revision,
    cases,
    counts,
    noImpactIdentified,
    activationRangeChanged,
    changedParameters,
    changedComponents,
  };
}

interface Influences {
  parameter: (key: string) => boolean;
  component: (key: string) => boolean;
}

/** Undeclared items, and items declared with no list, influence every function. */
function influenceLookup(parameters: ParameterDef[], components: ComponentDef[]): Influences {
  const p = new Map(parameters.map((d) => [d.key, d.influences]));
  const c = new Map(components.map((d) => [d.key, d.influences]));
  const affects = (list: string[] | null | undefined) => list == null || list.includes(AEB);
  return {
    parameter: (key) => affects(p.get(key)),
    component: (key) => affects(c.get(key)),
  };
}

function sameValue(a: ParamValue | undefined, b: ParamValue | undefined): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < EPS;
  return a === b;
}

function changedKeys(a: Record<string, ParamValue>, b: Record<string, ParamValue>): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => !sameValue(a[k], b[k])).sort();
}

function difference(
  params: Record<string, ParamValue>,
  components: Record<string, string>,
  target: Build,
  influences: Influences,
): Difference {
  return {
    parameters: changedKeys(params, target.parameters).filter(influences.parameter),
    components: changedKeys(components, target.components).filter(influences.component),
  };
}

const isEmpty = (d: Difference) => d.parameters.length === 0 && d.components.length === 0;

function within(value: number, nominal: number, plus: number, minus: number): boolean {
  return value >= nominal - minus - EPS && value <= nominal + plus + EPS;
}

/** True when the measured setup lies inside the case's test conditions (R152 6.1 to 6.4/6.5). */
function insideConditions(run: TestRun, c: TestCase): boolean {
  const s = run.setup;
  const subject = c.subjectSpeed;
  if (!within(s.subjectSpeed, subject.nominal, subject.plus, subject.minus)) return false;
  if (c.targetSpeed) {
    const t = c.targetSpeed;
    if (s.targetSpeed == null || !within(s.targetSpeed, t.nominal, t.plus, t.minus)) return false;
  } else if (s.targetSpeed != null && Math.abs(s.targetSpeed) > EPS) {
    return false;
  }
  return (
    s.load === c.load &&
    Math.abs(s.lateralOffsetM) <= 0.2 + EPS &&
    s.straightApproachS >= 2 - EPS &&
    s.ttcAtFunctionalStartS >= 4 - EPS &&
    s.surface === 'dry' &&
    Math.abs(s.slopePercent) <= 1 + EPS &&
    s.ambientC >= 0 &&
    s.ambientC <= 45 &&
    s.lightLux > 1000 &&
    s.fuelPercent >= 50 - EPS
  );
}

export interface CheckOutcome {
  check: CheckId;
  passed: boolean;
  /** Impact speed only: measured relative impact speed, km/h. */
  measuredKph?: number;
  /** Impact speed only: the 5.2.1.4 limit for the measured closing speed; null above the table. */
  limitKph?: number | null;
}

/** The result of each check in the case's check set, in the case's order. */
export function checkResults(run: TestRun, c: TestCase): CheckOutcome[] {
  return c.checks.map((check): CheckOutcome => {
    if (check === 'impact-speed') {
      const limit = impactSpeedLimit(closingSpeed(run.setup.subjectSpeed, run.setup.targetSpeed), c.load);
      return {
        check,
        passed: limit !== null && run.impactSpeed <= limit + EPS,
        measuredKph: run.impactSpeed,
        limitKph: limit,
      };
    }
    return { check, passed: run.checks.find((r) => r.check === check)?.passed === true };
  });
}

/** A run passes only when every check in the case's check set passes. */
function runPasses(run: TestRun, c: TestCase): boolean {
  return checkResults(run, c).every((r) => r.passed);
}

function compatibility(
  item: { vehicleVariant: string; testPlanRevision: string; buildId: string },
  approval: Approval,
  builds: Map<string, Build>,
): IncompatibleReason | Build {
  if (item.vehicleVariant !== approval.vehicleVariant) return 'other-variant';
  if (item.testPlanRevision !== approval.testPlanRevision) return 'other-test-plan';
  const b = builds.get(item.buildId);
  if (!b) return 'unknown-build';
  if (b.lineage !== approval.baselineLineage) return 'other-lineage';
  return b;
}

function isActive(a: Assumption, asOf: string): boolean {
  if (a.withdrawnAt && a.withdrawnAt <= asOf) return false;
  if (a.expiresAt && a.expiresAt < asOf) return false;
  return true;
}

function inRange(v: ParamValue | undefined, a: Assumption): boolean {
  return typeof v === 'number' && v >= a.lo - EPS && v <= a.hi + EPS;
}

function baselineHolds(a: Assumption, target: Build): boolean {
  return Object.entries(a.baseline)
    .filter(([k]) => k !== a.parameter)
    .every(([k, v]) => sameValue(target.parameters[k], v));
}

/** Whether one passing entry is usable under assumption a for the target build. */
function usableUnder(e: Entry, a: Assumption, target: Build): boolean {
  if (isEmpty(e.diff)) return true;
  return (
    e.diff.components.length === 0 &&
    e.diff.parameters.length === 1 &&
    e.diff.parameters[0] === a.parameter &&
    inRange(e.params[a.parameter], a) &&
    inRange(target.parameters[a.parameter], a) &&
    baselineHolds(a, target)
  );
}

/** Why a single passing entry cannot carry the case on its own. */
function entryReason(e: Entry, assumptions: Assumption[], target: Build): NeedsEvidenceReason {
  if (isEmpty(e.diff)) return 'second-run-needed';
  if (e.diff.components.length > 0) return 'component-changed';
  if (e.diff.parameters.length > 1) return 'multiple-parameters-changed';
  const p = e.diff.parameters[0];
  const named = assumptions.filter((a) => a.parameter === p);
  if (named.length === 0) return 'no-assumption-for-case';
  if (named.some((a) => usableUnder(e, a, target))) return 'second-run-needed';
  if (named.some((a) => !inRange(e.params[a.parameter], a) || !inRange(target.parameters[a.parameter], a))) {
    return 'outside-assumption-range';
  }
  return 'assumption-baseline-mismatch';
}

function evaluateCase(c: TestCase, input: EvaluateInput, influences: Influences): CaseResult {
  const { approval, evidence, access, revision } = input;
  const target = revision.toBuild;
  const builds = new Map(evidence.builds.map((b) => [b.id, b]));
  const resolved = new Set(evidence.resolutions.map((r) => r.evidenceId));

  const history: CaseResult['history'] = [];
  const entries: Entry[] = [];

  for (const r of evidence.runs.filter((x) => x.caseId === c.id)) {
    const compat = compatibility(r, approval, builds);
    if (typeof compat === 'string') {
      history.push({ id: r.id, kind: 'run', reason: compat });
    } else if (!insideConditions(r, c)) {
      history.push({ id: r.id, kind: 'run', reason: 'setup-outside-conditions' });
    } else {
      entries.push({
        id: r.id,
        kind: 'run',
        passed: runPasses(r, c),
        diff: difference(r.parameterSnapshot, r.componentSnapshot, target, influences),
        resolved: resolved.has(r.id),
        sourceRef: r.source.ref,
        params: r.parameterSnapshot,
      });
    }
  }

  for (const rep of evidence.reports.filter((x) => x.caseId === c.id)) {
    const compat = compatibility(rep, approval, builds);
    if (typeof compat === 'string') {
      history.push({ id: rep.id, kind: 'report', reason: compat });
    } else {
      entries.push(reportEntry(rep, compat, target, influences, resolved));
    }
  }

  const considered = entries.map(({ id, kind, passed, diff, resolved: res }) => ({ id, kind, passed, diff, resolved: res }));
  const base = { caseId: c.id, considered, history };

  // The viewer gate comes last, over a state computed from all evidence, so a
  // failure the viewer cannot see still decides the state, and nothing leaks.
  if (entries.some((e) => access.viewerCannotRead.has(e.sourceRef))) {
    return { caseId: c.id, state: 'evidence-restricted', citedEvidence: [], considered: [], history: [] };
  }

  const unreadable = entries.filter((e) => access.appCannotRead.has(e.sourceRef));
  if (unreadable.length > 0) {
    return { ...base, state: 'unable-to-verify', citedEvidence: unreadable.map((e) => e.id) };
  }

  const active = entries.filter((e) => !e.resolved);
  const failures = active.filter((e) => !e.passed && isEmpty(e.diff));
  if (failures.length > 0) {
    return { ...base, state: 'on-hold', citedEvidence: failures.map((e) => e.id) };
  }

  const passes = active.filter((e) => e.passed);
  const pair = acceptedPair(passes.filter((e) => isEmpty(e.diff)));
  if (pair) return { ...base, state: 'carried-forward', citedEvidence: pair };

  const assumptions = input.evidence.assumptions
    .filter((a) => isActive(a, input.asOf) && a.caseIds.includes(c.id))
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const a of assumptions) {
    const usable = passes.filter((e) => usableUnder(e, a, target));
    const assumedPair = acceptedPair(usable);
    if (assumedPair) {
      return { ...base, state: 'carried-forward-under-assumption', citedEvidence: assumedPair, assumptionId: a.id };
    }
  }

  const reasons = passes.map((e) => entryReason(e, assumptions, target));
  const reason = REASON_ORDER.find((r) => reasons.includes(r)) ?? 'no-compatible-evidence';
  return { ...base, state: 'needs-evidence', reason, citedEvidence: [] };
}

/** An accepted pair: one passing eligible report, or two passing runs. */
function acceptedPair(passes: Entry[]): string[] | null {
  const report = passes.find((e) => e.kind === 'report');
  if (report) return [report.id];
  const runs = passes.filter((e) => e.kind === 'run');
  const [first, second] = runs;
  return first && second ? [first.id, second.id] : null;
}

function reportEntry(
  rep: TestReport,
  b: Build,
  target: Build,
  influences: Influences,
  resolved: Set<string>,
): Entry {
  return {
    id: rep.id,
    kind: 'report',
    passed: rep.passed,
    diff: difference(b.parameters, b.components, target, influences),
    resolved: resolved.has(rep.id),
    sourceRef: rep.source.ref,
    params: b.parameters,
  };
}
