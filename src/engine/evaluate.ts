// The evidence rule: for one update revision, decide per R152 case whether the
// existing approval evidence still supports the target build.
// Pure and deterministic: same input, same output.

import { ALL_GROUPS, conditionsFor, groupOfCase, limitFor } from './regulation';
import { alikeVersions, type AlikeVersions } from './versions';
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
  type HoldReason,
  type IncompatibleReason,
  type NeedsEvidenceReason,
  type ParameterDef,
  type ParamValue,
  type RunCounts,
  type Resolution,
  type TestCase,
  type TestGroup,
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
  /** How the failure was resolved, if it was. */
  resolution: Resolution['kind'] | null;
  date: string;
  /** Position in the evidence, to order runs of the same day. */
  order: number;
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
  'passes-before-failure',
  'failed-on-new-values',
  'assumption-has-failures',
  'outside-assumption-range',
  'assumption-baseline-mismatch',
  'no-assumption-for-case',
  'multiple-parameters-changed',
  'component-changed',
  'no-compatible-evidence',
];

export function evaluateUpdate(input: EvaluateInput): UpdateResult {
  const { revision, approval } = input;
  const target = revision.toBuild;
  const alike = alikeVersions(input.evidence.statements ?? [], input.asOf);
  const lookups = Object.fromEntries(ALL_GROUPS.map((g) => [g, { ...influenceLookup(input.parameters, input.components, g), alike }])) as Record<
    TestGroup,
    Influences
  >;

  const changedParameters = changedKeys(revision.fromBuild.parameters, target.parameters);
  const changedComponents = changedKeys(revision.fromBuild.components, target.components);
  const noImpactIdentified = approval.cases
    .map((c) => lookups[groupOfCase(c)])
    .every((influences) => !changedParameters.some(influences.parameter) && !changedComponents.some(influences.component));
  const activationRangeChanged = changedParameters.some(
    (k) => input.parameters.find((p) => p.key === k)?.boundsActivation === true,
  );

  const cases = approval.cases.map((c) => evaluateCase(c, input, lookups[groupOfCase(c)]));
  const counts = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<CaseState, number>;
  for (const c of cases) counts[c.state] += 1;
  const hidden = counts['evidence-restricted'] + counts['unable-to-verify'] > 0;

  return {
    updateId: revision.updateId,
    revision: revision.revision,
    cases,
    counts,
    noImpactIdentified,
    activationRangeChanged,
    changedParameters,
    changedComponents,
    runCounts: hidden ? null : countRuns(approval.cases, cases),
  };
}

/** Runs performed and failed in each test group: R152 6.10.1 limits the failed share per group. */
function countRuns(testCases: readonly TestCase[], results: readonly CaseResult[]): RunCounts {
  const counts: RunCounts = {};
  for (const [i, c] of testCases.entries()) {
    const runs = results[i]!.considered.filter((e) => e.kind === 'run');
    const group = (counts[groupOfCase(c)] ??= { performed: 0, failed: 0 });
    group.performed += runs.length;
    group.failed += runs.filter((r) => !r.passed).length;
  }
  return counts;
}

interface Influences {
  parameter: (key: string) => boolean;
  component: (key: string) => boolean;
  /** Whether two versions of a component are the same for braking. */
  alike: AlikeVersions;
}

/** Whether an item influences a test group. Undeclared items, and items declared with no list, influence everything. */
export const influencesGroup = (list: string[] | null | undefined, group: TestGroup): boolean =>
  list == null || list.includes(AEB) || list.includes(`${AEB}.${group}`);

function influenceLookup(parameters: ParameterDef[], components: ComponentDef[], group: TestGroup): Omit<Influences, 'alike'> {
  const p = new Map(parameters.map((d) => [d.key, d.influences]));
  const c = new Map(components.map((d) => [d.key, d.influences]));
  return {
    parameter: (key) => influencesGroup(p.get(key), group),
    component: (key) => influencesGroup(c.get(key), group),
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
    components: changedKeys(components, target.components).filter((k) => influences.component(k) && !influences.alike(k, components[k], target.components[k])),
  };
}

const isEmpty = (d: Difference) => d.parameters.length === 0 && d.components.length === 0;

function within(value: number, nominal: number, plus: number, minus: number): boolean {
  return value >= nominal - minus - EPS && value <= nominal + plus + EPS;
}

/** True when the measured setup lies inside the case's test conditions (R152 6.1 to 6.7). */
export function insideConditions(run: TestRun, c: TestCase): boolean {
  const s = run.setup;
  const { maxOffsetM, aboveLux } = conditionsFor(c);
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
    Math.abs(s.lateralOffsetM) <= maxOffsetM + EPS &&
    s.straightApproachS >= 2 - EPS &&
    s.ttcAtFunctionalStartS >= 4 - EPS &&
    s.surface === 'dry' &&
    Math.abs(s.slopePercent) <= 1 + EPS &&
    s.ambientC >= 0 &&
    s.ambientC <= 45 &&
    s.lightLux > aboveLux &&
    s.fuelPercent >= 50 - EPS
  );
}

export interface CheckOutcome {
  check: CheckId;
  passed: boolean;
  /** Impact speed only: measured relative impact speed, km/h. */
  measuredKph?: number;
  /** Impact speed only: the limit at the measured speed (5.2.x.4); null above the table. */
  limitKph?: number | null;
}

/** The result of each check in the case's check set, in the case's order. */
export function checkResults(run: TestRun, c: TestCase): CheckOutcome[] {
  return c.checks.map((check): CheckOutcome => {
    if (check === 'impact-speed') {
      const limit = limitFor(c, run.setup);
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
  target: Build,
): IncompatibleReason | Build {
  if (item.vehicleVariant !== approval.vehicleVariant) return 'other-variant';
  if (item.testPlanRevision !== approval.testPlanRevision) return 'other-test-plan';
  const b = builds.get(item.buildId);
  if (!b) return 'unknown-build';
  if (b.lineage !== approval.baselineLineage || target.lineage !== approval.baselineLineage) return 'other-lineage';
  return b;
}

function isActive(a: Assumption, asOf: string): boolean {
  if (a.approvedAt > asOf) return false;
  if (a.withdrawnAt && a.withdrawnAt <= asOf) return false;
  if (a.expiresAt && a.expiresAt < asOf) return false;
  return true;
}

function inRange(v: ParamValue | undefined, a: Assumption): boolean {
  return typeof v === 'number' && v >= a.lo - EPS && v <= a.hi + EPS;
}

/** True when the target has the stated value for every other AEB input, and none is left unstated. */
function baselineHolds(a: Assumption, target: Build, influences: Influences): boolean {
  const parameters = new Set([...Object.keys(a.baseline), ...Object.keys(target.parameters).filter(influences.parameter)]);
  parameters.delete(a.parameter);
  const components = new Set([
    ...Object.keys(a.baselineComponents),
    ...Object.keys(target.components).filter(influences.component),
  ]);
  return (
    [...parameters].every((k) => k in a.baseline && sameValue(target.parameters[k], a.baseline[k])) &&
    [...components].every((k) => k in a.baselineComponents && influences.alike(k, a.baselineComponents[k], target.components[k]))
  );
}

/** Whether one entry counts for the target build under assumption a, whether it passed or failed. */
function usableUnder(e: Entry, a: Assumption, target: Build, influences: Influences): boolean {
  if (isEmpty(e.diff)) return true;
  return (
    e.diff.components.length === 0 &&
    e.diff.parameters.length === 1 &&
    e.diff.parameters[0] === a.parameter &&
    inRange(e.params[a.parameter], a) &&
    inRange(target.parameters[a.parameter], a) &&
    baselineHolds(a, target, influences)
  );
}

/** The failures and the passes that count together: the same inputs, or inputs an assumption makes interchangeable. */
interface Group {
  unresolved: Entry[];
  failures: Entry[];
  /** Passes that still count after the failures. */
  passes: Entry[];
}

function groupOf(entries: Entry[]): Group {
  const failures = entries.filter((e) => !e.passed);
  // A failure that was not a setup fault says something about the car, so only later passes answer it.
  const unanswered = failures.filter((e) => e.resolution === 'accepted-explanation');
  const later = (p: Entry, f: Entry) => p.date > f.date || (p.date === f.date && p.order > f.order);
  return {
    unresolved: failures.filter((e) => !e.resolution),
    failures,
    passes: entries.filter((e) => e.passed && !e.resolution && unanswered.every((f) => later(e, f))),
  };
}

/** R152 6.10.1 allows one repeat, so a second failure on the same inputs is not outweighed by passes. */
const REPEAT_LIMIT = 2;

function holdOn(g: Group, waiveRepeatLimit: boolean): { holdReason: HoldReason; citedEvidence: string[] } | null {
  if (g.unresolved.length > 0) return { holdReason: 'unresolved-failure', citedEvidence: g.unresolved.map((e) => e.id) };
  if (!waiveRepeatLimit && g.failures.length >= REPEAT_LIMIT) return { holdReason: 'failed-twice', citedEvidence: g.failures.map((e) => e.id) };
  return null;
}

type Decision = Pick<CaseResult, 'state' | 'reason' | 'holdReason' | 'citedEvidence' | 'assumptionId'>;

function decide(
  entries: Entry[],
  assumptions: Assumption[],
  target: Build,
  influences: Influences,
  waiveRepeatLimit = false,
): Decision {
  const exact = groupOf(entries.filter((e) => isEmpty(e.diff)));
  const exactHold = holdOn(exact, waiveRepeatLimit);
  if (exactHold) return { state: 'on-hold', ...exactHold };
  const pair = acceptedPair(exact.passes);
  if (pair) return { state: 'carried-forward', citedEvidence: pair };

  // Once a run on the new values has failed, an assumption no longer speaks for them.
  const failedHere = exact.failures.length > 0;
  const groups = assumptions.map((a) => ({ a, g: groupOf(entries.filter((e) => usableUnder(e, a, target, influences))) }));
  const pairs = (failedHere ? [] : groups).flatMap(({ a, g }) => {
    const citedEvidence = acceptedPair(g.passes);
    return citedEvidence ? [{ a, hold: holdOn(g, waiveRepeatLimit), citedEvidence }] : [];
  });
  const clean = pairs.find((p) => !p.hold);
  if (clean) {
    return { state: 'carried-forward-under-assumption', citedEvidence: clean.citedEvidence, assumptionId: clean.a.id };
  }
  // Results an assumption calls interchangeable include the failures.
  const held = pairs[0];
  if (held?.hold) return { state: 'on-hold', ...held.hold, assumptionId: held.a.id };

  const reasonFor = (e: Entry): NeedsEvidenceReason => {
    if (isEmpty(e.diff)) return exact.passes.includes(e) ? 'second-run-needed' : 'passes-before-failure';
    if (e.diff.components.length > 0) return 'component-changed';
    if (e.diff.parameters.length > 1) return 'multiple-parameters-changed';
    const named = groups.filter(({ a }) => a.parameter === e.diff.parameters[0]);
    if (named.length === 0) return 'no-assumption-for-case';
    const usable = named.filter(({ a }) => usableUnder(e, a, target, influences));
    if (usable.length > 0 && failedHere) return 'failed-on-new-values';
    if (usable.some(({ g }) => g.passes.includes(e) && !holdOn(g, waiveRepeatLimit))) return 'second-run-needed';
    if (usable.some(({ g }) => g.passes.includes(e))) return 'assumption-has-failures';
    if (usable.length > 0) return 'passes-before-failure';
    if (named.some(({ a }) => !inRange(e.params[a.parameter], a) || !inRange(target.parameters[a.parameter], a))) {
      return 'outside-assumption-range';
    }
    return 'assumption-baseline-mismatch';
  };
  const reasons = entries.filter((e) => e.passed && !e.resolution).map((e) => ({ id: e.id, reason: reasonFor(e) }));
  const reason = REASON_ORDER.find((r) => reasons.some((x) => x.reason === r)) ?? 'no-compatible-evidence';
  // One run is there already. Naming it says why one more is enough.
  return { state: 'needs-evidence', reason, citedEvidence: reason === 'second-run-needed' ? reasons.filter((x) => x.reason === reason).slice(0, 1).map((x) => x.id) : [] };
}

function evaluateCase(c: TestCase, input: EvaluateInput, influences: Influences): CaseResult {
  const { approval, evidence, access, revision } = input;
  const target = revision.toBuild;
  const builds = new Map(evidence.builds.map((b) => [b.id, b]));
  const resolutions = new Map(evidence.resolutions.map((r) => [r.evidenceId, r.kind]));

  const history: CaseResult['history'] = [];
  const entries: Entry[] = [];

  for (const [order, r] of evidence.runs.entries()) {
    if (r.caseId !== c.id) continue;
    const compat = compatibility(r, approval, builds, target);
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
        resolution: resolutions.get(r.id) ?? null,
        date: r.date,
        order,
        sourceRef: r.source.ref,
        params: r.parameterSnapshot,
      });
    }
  }

  for (const [order, rep] of evidence.reports.entries()) {
    if (rep.caseId !== c.id) continue;
    const compat = compatibility(rep, approval, builds, target);
    if (typeof compat === 'string') {
      history.push({ id: rep.id, kind: 'report', reason: compat });
    } else {
      entries.push({
        id: rep.id,
        kind: 'report',
        passed: rep.passed,
        diff: difference(compat.parameters, compat.components, target, influences),
        resolution: resolutions.get(rep.id) ?? null,
        date: rep.date,
        order,
        sourceRef: rep.source.ref,
        params: compat.parameters,
      });
    }
  }

  const considered = entries.map(({ id, kind, passed, diff, resolution }) => ({ id, kind, passed, diff, resolved: resolution !== null }));
  const base = { caseId: c.id, considered, history };

  // The viewer gate comes last, over all evidence, so a failure the viewer cannot
  // see still decides, and nothing leaks.
  if (entries.some((e) => access.viewerCannotRead.has(e.sourceRef))) {
    return { caseId: c.id, state: 'evidence-restricted', runsNeeded: 0, citedEvidence: [], considered: [], history: [] };
  }

  const unreadable = entries.filter((e) => access.appCannotRead.has(e.sourceRef));
  if (unreadable.length > 0) {
    return { ...base, state: 'unable-to-verify', runsNeeded: 0, citedEvidence: unreadable.map((e) => e.id) };
  }

  const assumptions = evidence.assumptions
    .filter((a) => isActive(a, input.asOf) && a.caseIds.includes(c.id))
    .sort((a, b) => a.id.localeCompare(b.id));

  const decision = decide(entries, assumptions, target, influences);
  // A held case counts the runs it would still need with its failures resolved, so a
  // failed run never looks like progress.
  const answered = entries.map((e): Entry => (e.passed || e.resolution ? e : { ...e, resolution: 'setup-fault' }));
  const open = decision.state === 'on-hold' ? decide(answered, assumptions, target, influences, true) : decision;
  const runsNeeded = open.state !== 'needs-evidence' ? 0 : open.reason === 'second-run-needed' ? 1 : 2;
  return { ...base, ...decision, runsNeeded };
}

/** An accepted pair: one passing eligible report, or two passing runs. */
function acceptedPair(passes: Entry[]): string[] | null {
  const report = passes.find((e) => e.kind === 'report');
  if (report) return [report.id];
  const runs = passes.filter((e) => e.kind === 'run');
  const [first, second] = runs;
  return first && second ? [first.id, second.id] : null;
}
