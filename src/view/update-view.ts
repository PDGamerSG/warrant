// Turns an engine result into the rows and sentences the project page shows.
// Wording follows the spec: plain counts, never "ship", "compliant" or "approved".

import type { EvaluateInput } from '../engine/evaluate';
import { caseLabel } from '../engine/regulation';
import type { CaseResult, CaseState, NeedsEvidenceReason, ParamValue, UpdateResult } from '../engine/types';

export const STATE_LABEL: Record<CaseState, string> = {
  'carried-forward': 'Carried forward',
  'carried-forward-under-assumption': 'Carried forward under assumption',
  'needs-evidence': 'Needs evidence',
  'on-hold': 'On hold',
  'evidence-restricted': 'Evidence restricted',
  'unable-to-verify': 'Unable to verify',
};

const REASON_TEXT: Record<NeedsEvidenceReason, string> = {
  'second-run-needed': 'Only one passing run matches the new build; R152 6.10 needs two.',
  'outside-assumption-range': "The new value is outside the assumption's range.",
  'assumption-baseline-mismatch': "Another AEB parameter differs from the assumption's baseline.",
  'no-assumption-for-case': 'An AEB parameter changed and no active assumption names this case.',
  'multiple-parameters-changed': 'More than one AEB parameter changed; assumptions never combine.',
  'component-changed': 'An AEB software component changed.',
  'no-compatible-evidence': 'No compatible runs exist for this case.',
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
  changes: Array<{ key: string; from: string; to: string }>;
  componentChanges: Array<{ key: string; from: string; to: string }>;
  rows: UpdateViewRow[];
}

function withUnit(value: ParamValue | undefined, unit: string | undefined): string {
  if (value === undefined) return '—';
  return unit ? `${value} ${unit}` : String(value);
}

function why(c: CaseResult, assumptionParam?: string): string {
  switch (c.state) {
    case 'carried-forward':
      return c.citedEvidence.length === 1
        ? 'An eligible test report on matching inputs.'
        : 'Two passing runs on matching inputs.';
    case 'carried-forward-under-assumption':
      return `Two passing runs; the change to ${assumptionParam ?? 'one parameter'} is covered by ${c.assumptionId}.`;
    case 'needs-evidence':
      return REASON_TEXT[c.reason ?? 'no-compatible-evidence'];
    case 'on-hold':
      return 'A run on matching inputs failed and has no documented resolution.';
    case 'evidence-restricted':
      return "You can't open some of the evidence for this case.";
    case 'unable-to-verify':
      return 'A source record could not be read.';
  }
}

function nextAction(c: CaseResult): string | null {
  if (c.state === 'needs-evidence') {
    return c.reason === 'second-run-needed' ? 'Add a second run on the new build' : 'Run this case on the new build';
  }
  if (c.state === 'on-hold') return 'Record a resolution or re-run the case';
  if (c.state === 'unable-to-verify') return 'Restore the source record';
  if (c.state === 'evidence-restricted') return 'Ask for access to the evidence';
  return null;
}

export function toUpdateView(result: UpdateResult, input: EvaluateInput): UpdateView {
  const units = new Map(input.parameters.map((p) => [p.key, p.unit]));
  const runs = new Map(input.evidence.runs.map((r) => [r.id, r]));
  const reports = new Map(input.evidence.reports.map((r) => [r.id, r]));
  const assumptions = new Map(input.evidence.assumptions.map((a) => [a.id, a]));
  const cases = new Map(input.approval.cases.map((c) => [c.id, c]));
  const { fromBuild, toBuild } = input.revision;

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
      why: why(c, a?.parameter),
      nextAction: nextAction(c),
      cited,
      ...(a && {
        assumption: {
          id: a.id,
          parameter: a.parameter,
          range: `${a.lo}–${a.hi}${unit ? ` ${unit}` : ''}`,
          basis: a.basis,
          reviewer: a.reviewer,
        },
      }),
    };
  });

  const supported = result.counts['carried-forward'] + result.counts['carried-forward-under-assumption'];
  const total = result.cases.length;
  const parts = [`${supported} of ${total} modeled cases supported`, `${result.counts['needs-evidence']} need evidence`, `${result.counts['on-hold']} on hold`];
  const hidden = result.counts['evidence-restricted'] + result.counts['unable-to-verify'];
  if (hidden > 0) parts.push(`${hidden} not visible`);

  return {
    updateId: result.updateId,
    revision: result.revision,
    headline: result.noImpactIdentified
      ? 'No impact identified on the modeled R152 cases'
      : supported === total
        ? 'Every modeled case keeps its evidence'
        : `${total - supported} of ${total} modeled cases need attention`,
    summary: parts.join(' · '),
    noImpactIdentified: result.noImpactIdentified,
    activationRangeChanged: result.activationRangeChanged,
    changes: result.changedParameters.map((key) => ({
      key,
      from: withUnit(fromBuild.parameters[key], units.get(key)),
      to: withUnit(toBuild.parameters[key], units.get(key)),
    })),
    componentChanges: result.changedComponents.map((key) => ({
      key,
      from: fromBuild.components[key] ?? '—',
      to: toBuild.components[key] ?? '—',
    })),
    rows,
  };
}
