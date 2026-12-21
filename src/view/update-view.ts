// Turns an engine result into the rows and sentences the project page shows.
// Wording follows the spec: plain counts, never "ship", "compliant" or "approved".

import { influencesGroup, type EvaluateInput } from '../engine/evaluate';
import { failedShares, runsNeeded } from '../engine/effort';
import { GROUP_LABEL, REGULATIONS, caseLabel, type Regulation } from '../engine/regulation';
import { isInForce, statementsBetween } from '../engine/versions';
import { type CaseResult, type CaseState, type NeedsEvidenceReason, type UpdateResult } from '../engine/types';
import { withUnit } from './format';

export const STATE_LABEL: Record<CaseState, string> = {
  'carried-forward': 'Still counts',
  'carried-forward-under-assumption': 'Still counts, by assumption',
  'needs-evidence': 'Needs new runs',
  'on-hold': 'On hold',
  'evidence-restricted': 'Evidence restricted',
  'unable-to-verify': 'Unable to verify',
};

const REASON_TEXT: Record<Exclude<NeedsEvidenceReason, 'second-run-needed'>, string> = {
  'passes-before-failure': 'The passing runs were driven before a failure that was not a test-setup fault.',
  'failed-on-new-values': 'A run on the new values failed, so the assumption no longer covers this test.',
  'assumption-has-failures': "The assumption's range also contains failed runs.",
  'outside-assumption-range': "The new value is outside the assumption's range.",
  'assumption-baseline-mismatch': "Another braking value differs from what the assumption states.",
  'no-assumption-for-case': 'This value changed, and no assumption names this test.',
  'multiple-parameters-changed': 'More than one braking value differs from the tested ones; assumptions never combine.',
  'component-changed': 'The braking software has a new version, and nobody has stated what it changes.',
  'no-compatible-evidence': 'No compatible runs exist for this test.',
};

export interface CitedEvidence {
  id: string;
  kind: 'run' | 'report';
  ref: string;
  buildId: string;
  date: string;
}

export interface UpdateViewRow {
  caseId: string;
  caseLabel: string;
  state: CaseState;
  stateLabel: string;
  why: string;
  nextAction: string | null;
  cited: CitedEvidence[];
  assumption?: { id: string; parameter: string; range: string; basis: string; reviewer: string };
}

export interface UpdateView {
  updateId: string;
  revision: number;
  headline: string;
  summary: string;
  noImpactIdentified: boolean;
  activationRangeChanged: boolean;
  /** Null while no run has failed, or when part of the evidence is hidden. */
  failedRuns: { text: string; aboveLimit: boolean } | null;
  changes: Array<{ key: string; label: string; from: string; to: string }>;
  componentChanges: Array<{ key: string; label: string; from: string; to: string }>;
  /** For changed items declared not to influence every braking test: who said so, when and why. */
  declarations: Array<{ item: string; says: string; by: string; /** True when `by` is a Jira account id. */ byAccount?: true; date: string; basis: string }>;
  /** New versions of braking components that nobody has described. Until then no run on the old version counts. */
  openVersions: Array<{ component: string; label: string; from: string; to: string }>;
  rows: UpdateViewRow[];
}

function why(c: CaseResult, regulation: Regulation, assumptionParam?: string): string {
  switch (c.state) {
    case 'carried-forward':
      return c.citedEvidence.length === 1
        ? 'An eligible test report on exactly these values.'
        : 'Two passing runs, driven on exactly these values.';
    case 'carried-forward-under-assumption':
      return `Two passing runs; the change to ${assumptionParam ?? 'one value'} is covered by assumption ${c.assumptionId}.`;
    case 'needs-evidence':
      return c.reason === 'second-run-needed'
        ? `Only one passing run matches the new build; ${regulation.short} ${regulation.twoRuns} needs two.`
        : REASON_TEXT[c.reason ?? 'no-compatible-evidence'];
    case 'on-hold':
      return c.holdReason === 'failed-twice'
        ? `Two runs that count for this test failed; ${regulation.short} ${regulation.share} allows one repeat.`
        : 'A run that counts for this test failed and its cause is not documented.';
    case 'evidence-restricted':
      return "You can't open some of the evidence for this test.";
    case 'unable-to-verify':
      return 'A source record could not be read.';
  }
}

function nextAction(c: CaseResult): string | null {
  if (c.state === 'needs-evidence') {
    return c.runsNeeded === 1 ? 'Drive one more run on the new build' : 'Drive two runs on the new build';
  }
  if (c.state === 'on-hold') {
    return c.holdReason === 'failed-twice' ? 'Change the value, or agree the next step with the Technical Service' : 'Record why it failed';
  }
  if (c.state === 'unable-to-verify') return 'Restore the source record';
  if (c.state === 'evidence-restricted') return 'Ask for access to the evidence';
  return null;
}

/** The answer in one sentence. */
function headline(result: UpdateResult, supported: number): string {
  const total = result.cases.length;
  if (supported === total) {
    return result.noImpactIdentified
      ? `No impact identified: all ${total} tests still count`
      : `All ${total} tests still count`;
  }
  const runs = runsNeeded(result.cases);
  const held = result.counts['on-hold'];
  if (supported === 0 && held === 0 && runs === total * 2) return `No test still counts: drive all ${runs} runs again`;
  const work = runs > 0 ? `drive ${runs} new ${runs === 1 ? 'run' : 'runs'}, not ${total * 2}` : 'no new runs needed';
  return `${supported} of ${total} tests still count: ${work}${held > 0 ? `; ${held} on hold` : ''}`;
}

/** Failed runs against the share the regulation allows in each test group, once there are any. */
function failedRuns(result: UpdateResult, { short, share, moreRuns }: Regulation): UpdateView['failedRuns'] {
  const shares = failedShares(result.runCounts ?? {});
  if (shares.length === 0) return null;
  return {
    text: shares
      .map(
        (s) =>
          `${s.failed} of ${s.performed} ${GROUP_LABEL[s.group]} runs failed (${s.percent.toFixed(1)}%). ${short} ${share} allows at most ${s.limit}%, resolved failures included.${moreRuns && s.group === 'pedestrian' && s.performed < 10 ? ` With fewer than 10 runs in this group, more may be driven to reach 10 (${moreRuns}).` : ''}`,
      )
      .join(' '),
    aboveLimit: shares.some((s) => s.aboveLimit),
  };
}

function declaredScope(influences: string[] | null, { groups: all }: Regulation): string {
  const groups = all.filter((g) => influencesGroup(influences, g)).map((g) => GROUP_LABEL[g]);
  return groups.length === 0 ? 'declared not to affect braking' : `declared to affect only ${groups.join(' and ')} tests`;
}

export function toUpdateView(result: UpdateResult, input: EvaluateInput): UpdateView {
  const regulation = REGULATIONS[input.approval.regulation];
  const units = new Map(input.parameters.map((p) => [p.key, p.unit]));
  const labels = new Map([...input.parameters, ...input.components].map((d) => [d.key, d.label]));
  const changed = new Set([...result.changedParameters, ...result.changedComponents]);
  const runs = new Map(input.evidence.runs.map((r) => [r.id, r]));
  const reports = new Map(input.evidence.reports.map((r) => [r.id, r]));
  const assumptions = new Map(input.evidence.assumptions.map((a) => [a.id, a]));
  const cases = new Map(input.approval.cases.map((c) => [c.id, c]));
  const { fromBuild, toBuild } = input.revision;

  const inForce = (input.evidence.statements ?? []).filter((s) => isInForce(s, input.asOf));
  const versions = result.changedComponents.flatMap((key) => {
    const def = input.components.find((d) => d.key === key);
    const [from, to] = [fromBuild.components[key], toBuild.components[key]];
    const matters = regulation.groups.some((g) => influencesGroup(def?.influences, g));
    return from && to && matters ? [{ component: key, label: def?.label ?? key, from, to, said: statementsBetween(inForce, key, from, to) }] : [];
  });

  /** Whether a run that counts was driven on another version than the new software has. */
  const overVersions = (c: CaseResult) => c.citedEvidence.some((id) => versions.some((v) => v.said && runs.get(id)?.componentSnapshot[v.component] !== toBuild.components[v.component]));

  const rows = result.cases.map((c): UpdateViewRow => {
    const tc = cases.get(c.caseId);
    const a = c.assumptionId ? assumptions.get(c.assumptionId) : undefined;
    const cited = c.citedEvidence.flatMap((id): CitedEvidence[] => {
      const run = runs.get(id);
      if (run) return [{ id, kind: 'run', ref: run.source.ref, buildId: run.buildId, date: run.date }];
      const rep = reports.get(id);
      if (rep) return [{ id, kind: 'report', ref: rep.source.ref, buildId: rep.buildId, date: rep.date }];
      return [];
    });
    const unit = a ? units.get(a.parameter) : undefined;
    return {
      caseId: c.caseId,
      caseLabel: tc ? caseLabel(tc) : c.caseId,
      state: c.state,
      stateLabel: STATE_LABEL[c.state],
      why: c.state === 'carried-forward' && overVersions(c) ? `Two passing runs on these values. The new version is covered by statement ${versions.flatMap((v) => v.said ?? []).map((x) => x.id).join(', ')}.` : why(c, regulation, a ? (labels.get(a.parameter) ?? a.parameter).toLowerCase() : undefined),
      nextAction: nextAction(c),
      cited,
      ...(a && {
        assumption: {
          id: a.id,
          parameter: labels.get(a.parameter) ?? a.parameter,
          range: `${a.lo}–${a.hi}${unit ? ` ${unit}` : ''}`,
          basis: a.basis,
          reviewer: a.reviewer,
        },
      }),
    };
  });

  const supported = result.counts['carried-forward'] + result.counts['carried-forward-under-assumption'];
  const total = result.cases.length;
  const parts = [`${supported} of ${total} tests still count`, `${result.counts['needs-evidence']} need new runs`, `${result.counts['on-hold']} on hold`];
  const hidden = result.counts['evidence-restricted'] + result.counts['unable-to-verify'];
  if (hidden > 0) parts.push(`${hidden} not visible`);

  return {
    updateId: result.updateId,
    revision: result.revision,
    headline: headline(result, supported),
    summary: parts.join(' · '),
    noImpactIdentified: result.noImpactIdentified,
    activationRangeChanged: result.activationRangeChanged,
    failedRuns: failedRuns(result, regulation),
    openVersions: versions.filter((v) => !v.said).map(({ said: _none, ...v }) => v),
    declarations: [...input.parameters, ...input.components]
      .filter((d) => changed.has(d.key) && !regulation.groups.every((g) => influencesGroup(d.influences, g)))
      .map((d) => ({
        item: d.label,
        says: declaredScope(d.influences, regulation),
        by: d.declaration?.by ?? 'nobody on record',
        date: d.declaration?.date ?? '—',
        basis: d.declaration?.basis ?? 'No basis recorded.',
      }))
      .concat(
        versions.flatMap(({ label, said }) =>
          (said ?? []).map((s) => ({
            item: `${label} ${s.from} to ${s.to}`,
            says: 'stated to change nothing else in braking',
            by: s.reviewer,
            ...(s.byAccount && { byAccount: true as const }),
            date: s.approvedAt,
            basis: s.basis,
          })),
        ),
      ),
    changes: result.changedParameters.map((key) => ({
      key,
      label: labels.get(key) ?? key,
      from: withUnit(fromBuild.parameters[key], units.get(key)),
      to: withUnit(toBuild.parameters[key], units.get(key)),
    })),
    componentChanges: result.changedComponents.map((key) => ({
      key,
      label: labels.get(key) ?? key,
      from: fromBuild.components[key] ?? '—',
      to: toBuild.components[key] ?? '—',
    })),
    rows,
  };
}
