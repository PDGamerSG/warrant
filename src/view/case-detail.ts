// The evidence drawer for one case: the runs behind its state, each check, the
// AEB values compared with the new build, the assumption used and the resolution
// history. Built from the engine result, so a restricted case reveals nothing.

import { checkResults, evaluateUpdate, type EvaluateInput } from '../engine/evaluate';
import { GROUP_LABEL, caseLabel, failedShareLimit, groupOfCase, regulationOf, type Regulation } from '../engine/regulation';
import type {
  CaseResult,
  CaseState,
  CheckId,
  IncompatibleReason,
  RegulationName,
  Resolution,
  TestGroup,
  TestRun,
  UpdateResult,
} from '../engine/types';
import { softwareDoubts } from '../evidence/software-doubt';
import { withUnit } from './format';
import { STATE_LABEL } from './update-view';

export type EvidenceRole = 'holds' | 'supports' | 'considered' | 'set-aside';

export interface DrawerCheck {
  check: CheckId;
  label: string;
  passed: boolean;
  detail?: string;
}

export interface DrawerEvidence {
  id: string;
  kind: 'run' | 'report';
  ref: string;
  buildId: string;
  date: string;
  role: EvidenceRole;
  passed: boolean;
  resolved: boolean;
  note: string;
  /** AEB parameters and components that differ from the new build. */
  differences: Array<{ key: string; label: string; evidence: string; target: string }>;
  /** Empty for reports. */
  checks: DrawerCheck[];
  /** Measured subject and target speed, for runs. */
  setup?: string;
}

export interface CaseDetail {
  caseId: string;
  caseLabel: string;
  regulation: RegulationName;
  paragraphs: string[];
  /** Where the regulation asks for the cause of a failed run, such as "R152 6.10.2". */
  failureParagraph: string;
  state: CaseState;
  stateLabel: string;
  restricted: boolean;
  targetBuildId: string;
  evidence: DrawerEvidence[];
  assumption?: {
    id: string;
    parameter: string;
    range: string;
    basis: string;
    reviewer: string;
    /** True when `reviewer` is a Jira account id. */
    byAccount: boolean;
    approvedAt: string;
    caseIds: string[];
  };
  resolutions: Array<{ id: string; ref: string; kindLabel: string; technicalServiceRef: string; note: string; reviewer: string; resolvedAt: string }>;
  /** Shown when a run on the new build's AEB inputs failed, resolved or not. */
  thirdAttempt: { rule: string; sameInputFailed: number; sameInputPassed: number } | null;
  /** Failed runs holding the case that a reviewer can resolve. */
  resolvable: Array<{ runId: string; ref: string }>;
  /** True when the test stays on hold even with every cause recorded, because two runs that count together failed. */
  holdStays: boolean;
}

/** What each check asks for; timing and speed range differ between car and crossing targets (5.2.1 to 5.2.3). */
function checkLabel(check: CheckId, group: TestGroup, regulation: Regulation): string {
  const car = group === 'car';
  const labels: Record<CheckId, string> = {
    'impact-speed': 'Impact speed',
    'warning-timing': car ? 'Collision warning at least 0.8 s before emergency braking' : 'Collision warning no later than emergency braking',
    'warning-modes': 'Warning in at least two modes',
    'braking-demand': `Emergency braking demand at least ${regulation.brakingDemand} m/s²`,
    activation: `Activation across ${car ? regulation.activeForCars : '20–60 km/h'}`,
  };
  return labels[check];
}

const SET_ASIDE: Record<IncompatibleReason, string> = {
  'other-case': 'Another test',
  'other-variant': 'Another vehicle variant',
  'other-test-plan': 'Another test-plan revision',
  'other-lineage': 'A build outside the approval baseline lineage',
  'unknown-build': 'A build Warrant does not know',
  'setup-outside-conditions': "Measured setup outside the test conditions",
};

const KIND_LABEL: Record<Resolution['kind'], string> = {
  'setup-fault': 'Test-setup fault',
  'accepted-explanation': 'Another cause',
};

const thirdAttemptRule = (group: TestGroup, { short, twoRuns }: Regulation) =>
  `${short} ${twoRuns}: when one of the first two runs fails, a third attempt is allowed. Failed runs may be at most ` +
  `${failedShareLimit(group)}% of the ${GROUP_LABEL[group]} runs performed, and the root cause is documented with the Technical Service.`;

const ROLE_ORDER: EvidenceRole[] = ['holds', 'supports', 'considered', 'set-aside'];

const utc = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

export function toCaseDetails(result: UpdateResult, input: EvaluateInput): Record<string, CaseDetail> {
  return Object.fromEntries(result.cases.map((c) => [c.caseId, caseDetail(c, input)]));
}

function caseDetail(c: CaseResult, input: EvaluateInput): CaseDetail {
  const testCase = input.approval.cases.find((x) => x.id === c.caseId)!;
  const target = input.revision.toBuild;
  const regulation = regulationOf(testCase.category);
  const base = {
    caseId: c.caseId,
    regulation: regulation.name,
    failureParagraph: `${regulation.short} ${regulation.cause}`,
    caseLabel: caseLabel(testCase),
    paragraphs: testCase.paragraphs,
    state: c.state,
    stateLabel: STATE_LABEL[c.state],
    targetBuildId: target.id,
  };
  if (c.state === 'evidence-restricted') {
    return { ...base, restricted: true, evidence: [], resolutions: [], thirdAttempt: null, resolvable: [], holdStays: false };
  }

  const units = new Map(input.parameters.map((p) => [p.key, p.unit]));
  const labels = new Map([...input.parameters, ...input.components].map((d) => [d.key, d.label]));
  const runs = new Map(input.evidence.runs.map((r) => [r.id, r]));
  const reports = new Map(input.evidence.reports.map((r) => [r.id, r]));
  const builds = new Map(input.evidence.builds.map((b) => [b.id, b]));
  const cited = new Set(c.citedEvidence);
  const citedRole: EvidenceRole | null =
    c.state === 'on-hold' ? 'holds' : c.state.startsWith('carried-forward') ? 'supports' : null;

  const describe = (id: string, kind: 'run' | 'report') => {
    const run = kind === 'run' ? runs.get(id) : undefined;
    const report = kind === 'report' ? reports.get(id) : undefined;
    return {
      ref: run?.source.ref ?? report?.source.ref ?? id,
      buildId: run?.buildId ?? report?.buildId ?? '—',
      date: run?.date ?? report?.date ?? '—',
      checks: run ? runChecks(run, testCase) : [],
      ...(run && { setup: setupText(run) }),
      doubts: run ? softwareDoubts(run, testCase, input.parameters, [input.revision.fromBuild]) : [],
      run,
      build: report ? builds.get(report.buildId) : undefined,
    };
  };

  const considered: DrawerEvidence[] = c.considered.map((e) => {
    const d = describe(e.id, e.kind);
    const params = d.run?.parameterSnapshot ?? d.build?.parameters ?? {};
    const components = d.run?.componentSnapshot ?? d.build?.components ?? {};
    const differences = [
      ...e.diff.parameters.map((key) => ({
        key,
        label: labels.get(key) ?? key,
        evidence: withUnit(params[key], units.get(key)),
        target: withUnit(target.parameters[key], units.get(key)),
      })),
      ...e.diff.components.map((key) => ({ key, label: labels.get(key) ?? key, evidence: components[key] ?? '—', target: target.components[key] ?? '—' })),
    ];
    const same = differences.length === 0;
    const note = [
      same ? 'Driven on the same braking values as the new software.' : `Driven with a different ${differences.map((x) => x.label.toLowerCase()).join(' and ')}.`,
      e.resolved ? 'Failure resolved.' : null,
      ...d.doubts.map((x) => `${x.what} ${x.measured} before impact. That fits the approved software (${x.approved}) better than this build (${x.named}).`),
    ]
      .filter(Boolean)
      .join(' ');
    return {
      id: e.id,
      kind: e.kind,
      ref: d.ref,
      buildId: d.buildId,
      date: d.date,
      role: cited.has(e.id) && citedRole ? citedRole : 'considered',
      passed: e.passed,
      resolved: e.resolved,
      note,
      differences,
      checks: d.checks,
      ...(d.setup && { setup: d.setup }),
    };
  });

  const setAside: DrawerEvidence[] = c.history.map((h) => {
    const d = describe(h.id, h.kind);
    return {
      id: h.id,
      kind: h.kind,
      ref: d.ref,
      buildId: d.buildId,
      date: d.date,
      role: 'set-aside',
      passed: d.checks.length > 0 ? d.checks.every((x) => x.passed) : (reports.get(h.id)?.passed ?? false),
      resolved: false,
      note: `${SET_ASIDE[h.reason]}; kept as history, never counted.${h.reason === 'setup-outside-conditions' && d.checks.some((x) => !x.passed) ? ` It failed: ${regulation.short} ${regulation.cause} still asks for its cause in the test report.` : ''}`,
      differences: [],
      checks: d.checks,
      ...(d.setup && { setup: d.setup }),
    };
  });

  const evidence = [...considered, ...setAside].sort(
    (a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );

  const sameInput = c.considered.filter((e) => e.diff.parameters.length === 0 && e.diff.components.length === 0);
  const sameInputFailed = sameInput.filter((e) => !e.passed).length;
  const thirdAttempt =
    sameInputFailed > 0
      ? { rule: thirdAttemptRule(groupOfCase(testCase), regulation), sameInputFailed, sameInputPassed: sameInput.filter((e) => e.passed).length }
      : null;

  const caseEvidence = new Set([...c.considered.map((e) => e.id), ...c.history.map((h) => h.id)]);
  const resolutions = input.evidence.resolutions
    .filter((r) => caseEvidence.has(r.evidenceId))
    .map((r) => ({
      id: r.id,
      ref: runs.get(r.evidenceId)?.source.ref ?? reports.get(r.evidenceId)?.source.ref ?? r.evidenceId,
      kindLabel: KIND_LABEL[r.kind],
      technicalServiceRef: r.technicalServiceRef,
      note: r.note,
      reviewer: r.reviewer,
      resolvedAt: utc(r.resolvedAt),
    }));

  const resolvable =
    c.state === 'on-hold' && c.holdReason === 'unresolved-failure'
      ? c.citedEvidence.flatMap((id) => {
          const run = runs.get(id);
          return run ? [{ runId: id, ref: run.source.ref }] : [];
        })
      : [];

  const recorded = resolvable.map(({ runId }): Resolution => ({ id: `then-${runId}`, evidenceId: runId, kind: 'setup-fault', technicalServiceRef: '', note: '', reviewer: '', resolvedAt: '' }));
  const holdStays =
    resolvable.length > 0 &&
    evaluateUpdate({ ...input, evidence: { ...input.evidence, resolutions: [...input.evidence.resolutions, ...recorded] } }).cases.find((x) => x.caseId === c.caseId)?.state === 'on-hold';

  const a = c.assumptionId ? input.evidence.assumptions.find((x) => x.id === c.assumptionId) : undefined;
  const unit = a ? units.get(a.parameter) : undefined;

  return {
    ...base,
    restricted: false,
    evidence,
    ...(a && {
      assumption: {
        id: a.id,
        parameter: input.parameters.find((p) => p.key === a.parameter)?.label ?? a.parameter,
        range: `${a.lo}–${a.hi}${unit ? ` ${unit}` : ''}`,
        basis: a.basis,
        reviewer: a.reviewer,
        byAccount: a.byAccount === true,
        approvedAt: a.approvedAt,
        caseIds: a.caseIds,
      },
    }),
    resolutions,
    thirdAttempt,
    resolvable,
    holdStays,
  };
}

function runChecks(run: TestRun, testCase: EvaluateInput['approval']['cases'][number]): DrawerCheck[] {
  return checkResults(run, testCase).map((r) => ({
    check: r.check,
    label: checkLabel(r.check, groupOfCase(testCase), regulationOf(testCase.category)),
    passed: r.passed,
    ...(r.check === 'impact-speed' && {
      detail:
        r.limitKph === null || r.limitKph === undefined
          ? `${r.measuredKph} km/h measured; the speed is above the impact table`
          : `${r.measuredKph} km/h measured, limit ${r.limitKph} km/h`,
    }),
  }));
}

function setupText(run: TestRun): string {
  const s = run.setup;
  const target = s.targetSpeed == null || s.targetSpeed === 0 ? 'stationary target' : `target ${s.targetSpeed} km/h`;
  const times = [
    s.brakeStartTtcS === undefined ? null : `braking began ${s.brakeStartTtcS} s before impact`,
    s.warningTtcS === undefined ? null : `warning ${s.warningTtcS} s before impact`,
  ];
  return [`${s.subjectSpeed} km/h`, target, s.load === 'max-mass' ? 'fully loaded' : 'driver only', ...times].filter(Boolean).join(', ');
}
