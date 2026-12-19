// The evidence map for the page: the slider reads its case rows from here, so
// moving it needs no server call, and the chart and table show every range.

import type { EvaluateInput } from '../engine/evaluate';
import { evaluateAt, evidenceMap, type ValueRange } from '../engine/evidence-map';
import type { CaseState } from '../engine/types';
import type { EditableParameter } from './edits';
import { rangeText } from './format';
import { toUpdateView } from './update-view';

export interface MapCase {
  state: CaseState;
  stateLabel: string;
  why: string;
  nextAction: string | null;
}

export interface MapRange extends ValueRange {
  label: string;
  marks: string[];
  supported: number;
  needsEvidence: number;
  onHold: number;
  runsNeeded: number;
  cases: Record<string, MapCase>;
}

export interface MapView {
  parameter: string;
  label: string;
  meaning: string;
  unit: string;
  lo: number;
  hi: number;
  step: number;
  current: number | null;
  proposed: number;
  segments: MapRange[];
  fewestText: string | null;
  chart: Array<{ range: string; cases: number; state: string }>;
}

const contains = (r: ValueRange, v: number) =>
  (v > r.from || (r.includesFrom && v === r.from)) && (v < r.to || (r.includesTo && v === r.to));

export function segmentFor(view: MapView, value: number): MapRange | undefined {
  return view.segments.find((s) => contains(s, value));
}

/** Short axis label, such as "1 to <1.1". */
function shortLabel(r: ValueRange): string {
  if (r.from === r.to) return String(r.from);
  return `${r.includesFrom ? '' : '>'}${r.from} to ${r.includesTo ? '' : '<'}${r.to}`;
}

export function toMapView(input: EvaluateInput, parameter: EditableParameter): MapView {
  const map = evidenceMap(input, parameter.key, parameter);
  const segments = map.segments.map((s): MapRange => {
    const rows = toUpdateView(evaluateAt(input, parameter.key, s.sample), input).rows;
    return {
      from: s.from,
      to: s.to,
      includesFrom: s.includesFrom,
      includesTo: s.includesTo,
      label: shortLabel(s),
      marks: [
        ...(contains(s, map.proposed) ? ['Proposed'] : []),
        ...(map.current !== null && contains(s, map.current) ? ['Before the update'] : []),
      ],
      supported: s.supported,
      needsEvidence: s.needsEvidence,
      onHold: s.onHold,
      runsNeeded: s.runsNeeded,
      cases: Object.fromEntries(
        rows.map(({ caseId, state, stateLabel, why, nextAction }) => [caseId, { state, stateLabel, why, nextAction }]),
      ),
    };
  });

  const fewest = map.fewest;
  const ranges = fewest?.ranges.map((r) => rangeText(r, map.unit)).join(', or ');
  return {
    parameter: parameter.key,
    label: parameter.label,
    meaning: parameter.meaning,
    unit: map.unit,
    lo: parameter.lo,
    hi: parameter.hi,
    step: parameter.step,
    current: map.current,
    proposed: map.proposed,
    segments,
    fewestText: fewest
      ? `Of the changed values${fewest.leavesOutHolds ? ' with no case on hold' : ''}, ${ranges} ${fewest.ranges.length > 1 ? 'need' : 'needs'} the fewest new runs: ${fewest.runsNeeded}.`
      : null,
    chart: segments.flatMap((s) =>
      [
        { range: s.label, cases: s.supported, state: 'Keeps evidence' },
        { range: s.label, cases: s.needsEvidence, state: 'Needs new runs' },
        { range: s.label, cases: s.onHold, state: 'On hold' },
      ].filter((d) => d.cases > 0),
    ),
  };
}
