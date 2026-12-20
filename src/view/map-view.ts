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
  /** New runs the test needs at this value. */
  runs: number;
}

export interface MapRange extends ValueRange {
  label: string;
  /** One value inside the range. */
  sample: number;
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
}

const contains = (r: ValueRange, v: number) =>
  (v > r.from || (r.includesFrom && v === r.from)) && (v < r.to || (r.includesTo && v === r.to));

export function segmentFor(view: MapView, value: number): MapRange | undefined {
  return view.segments.find((s) => contains(s, value));
}

/** Short column label, such as "1–1.1". The table of all values says which ends belong to a range. */
function shortLabel(r: ValueRange, lo: number, hi: number): string {
  if (r.from === r.to) return String(r.from);
  if (r.from === lo && r.to !== hi) return `${r.includesTo ? '≤' : '<'}${r.to}`;
  if (r.to === hi && r.from !== lo) return `${r.includesFrom ? '≥' : '>'}${r.from}`;
  return `${r.from}–${r.to}`;
}

export function toMapView(input: EvaluateInput, parameter: EditableParameter): MapView {
  const map = evidenceMap(input, parameter.key, parameter);
  const segments = map.segments.map((s): MapRange => {
    const result = evaluateAt(input, parameter.key, s.sample);
    const rows = toUpdateView(result, input).rows;
    const runs = new Map(result.cases.map((c) => [c.caseId, c.runsNeeded]));
    return {
      from: s.from,
      to: s.to,
      includesFrom: s.includesFrom,
      includesTo: s.includesTo,
      label: shortLabel(s, parameter.lo, parameter.hi),
      sample: s.sample,
      marks: [
        ...(contains(s, map.proposed) ? ['Saved'] : []),
        ...(map.current !== null && contains(s, map.current) ? ['Approved'] : []),
      ],
      supported: s.supported,
      needsEvidence: s.needsEvidence,
      onHold: s.onHold,
      runsNeeded: s.runsNeeded,
      cases: Object.fromEntries(
        rows.map(({ caseId, state, stateLabel, why, nextAction }) => [caseId, { state, stateLabel, why, nextAction, runs: runs.get(caseId) ?? 0 }]),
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
      ? `${
          !fewest.leavesOutHolds && fewest.ranges.some((r) => contains(r, map.proposed)) && map.proposed !== map.current
            ? `No other change of it needs fewer new runs than the saved value: ${fewest.runsNeeded}.`
            : `Fewest new runs${fewest.leavesOutHolds ? ' with no test on hold' : ''}: ${fewest.runsNeeded} (${ranges}).`
        }${map.current === null ? '' : ` ${map.current} ${map.unit} is the approved value.`}`
      : null,
  };
}
