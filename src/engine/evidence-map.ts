// Which values of one calibration parameter keep which evidence.
//
// The evidence rule compares the proposed value only with fixed numbers: the
// values recorded runs were driven with, the ends of assumption ranges and
// assumption baselines. Between two neighbouring numbers the answer cannot
// change, so evaluating each number once and one value between each pair covers
// the whole range exactly, without sampling.

import { runsNeeded } from './effort';
import { evaluateUpdate, type EvaluateInput } from './evaluate';
import type { CaseState, ParamValue, UpdateResult } from './types';

export interface ValueRange {
  from: number;
  to: number;
  includesFrom: boolean;
  includesTo: boolean;
}

export interface MapSegment extends ValueRange {
  /** One value inside the range; every other value in it gives the same result. */
  sample: number;
  states: Record<string, CaseState>;
  supported: number;
  needsEvidence: number;
  onHold: number;
  runsNeeded: number;
}

export interface EvidenceMap {
  parameter: string;
  unit: string;
  /** Value in the build the update starts from. */
  current: number | null;
  /** Value the update proposes. */
  proposed: number;
  segments: MapSegment[];
  /** The changed values in the range that need the fewest new runs. Values with a case on hold are left out. */
  fewest: { runsNeeded: number; leavesOutHolds: boolean; ranges: ValueRange[] } | null;
}

/** Evaluates the same update with one parameter set to another value. */
export function evaluateAt(input: EvaluateInput, parameter: string, value: number): UpdateResult {
  const to = input.revision.toBuild;
  const toBuild = { ...to, parameters: { ...to.parameters, [parameter]: value } };
  return evaluateUpdate({ ...input, revision: { ...input.revision, toBuild } });
}

const isNumber = (v: ParamValue | undefined): v is number => typeof v === 'number';

/** Every number the rule can compare the proposed value with, inside the range. */
function breakpoints(input: EvaluateInput, parameter: string, lo: number, hi: number): number[] {
  const { runs, reports, builds, assumptions } = input.evidence;
  const reportBuilds = new Set(reports.map((r) => r.buildId));
  const values = [
    lo,
    hi,
    ...runs.map((r) => r.parameterSnapshot[parameter]),
    ...builds.filter((b) => reportBuilds.has(b.id)).map((b) => b.parameters[parameter]),
    ...assumptions.filter((a) => a.parameter === parameter).flatMap((a) => [a.lo, a.hi]),
    ...assumptions.map((a) => a.baseline[parameter]),
  ];
  return [...new Set(values.filter(isNumber).filter((v) => v >= lo && v <= hi))].sort((a, b) => a - b);
}

export function evidenceMap(input: EvaluateInput, parameter: string, range: { lo: number; hi: number }): EvidenceMap {
  const proposed = input.revision.toBuild.parameters[parameter];
  if (!isNumber(proposed)) throw new Error(`${parameter} has no numeric value`);
  const current = input.revision.fromBuild.parameters[parameter];

  const reasons = new Map<number, string>();
  const segmentAt = (value: number, r: ValueRange): MapSegment => {
    const result = evaluateAt(input, parameter, value);
    reasons.set(value, result.cases.map((c) => `${c.reason ?? c.holdReason ?? ''}:${c.runsNeeded}`).join('|'));
    return {
      ...r,
      sample: value,
      states: Object.fromEntries(result.cases.map((c) => [c.caseId, c.state])),
      supported: result.counts['carried-forward'] + result.counts['carried-forward-under-assumption'],
      needsEvidence: result.counts['needs-evidence'],
      onHold: result.counts['on-hold'],
      runsNeeded: runsNeeded(result.cases),
    };
  };

  const points = breakpoints(input, parameter, range.lo, range.hi);
  const pieces = points.flatMap((p, i) => {
    const at = segmentAt(p, { from: p, to: p, includesFrom: true, includesTo: true });
    const next = points[i + 1];
    if (next === undefined) return [at];
    return [at, segmentAt((p + next) / 2, { from: p, to: next, includesFrom: false, includesTo: false })];
  });

  const same = (a: MapSegment, b: MapSegment) =>
    reasons.get(a.sample) === reasons.get(b.sample) && Object.keys(a.states).every((k) => a.states[k] === b.states[k]);
  const segments = pieces.reduce<MapSegment[]>((out, piece) => {
    const last = out[out.length - 1];
    if (last && same(last, piece)) {
      out[out.length - 1] = { ...last, to: piece.to, includesTo: piece.includesTo };
    } else {
      out.push(piece);
    }
    return out;
  }, []);

  const other = segments.filter((s) => !(s.from === s.to && s.from === current));
  const changed = other.filter((s) => s.onHold === 0);
  const least = changed.length > 0 ? Math.min(...changed.map((s) => s.runsNeeded)) : null;
  return {
    parameter,
    unit: input.parameters.find((p) => p.key === parameter)?.unit ?? '',
    current: isNumber(current) ? current : null,
    proposed,
    segments,
    fewest:
      least === null
        ? null
        : {
            runsNeeded: least,
            leavesOutHolds: changed.length < other.length,
            ranges: changed
              .filter((s) => s.runsNeeded === least)
              .map(({ from, to, includesFrom, includesTo }) => ({ from, to, includesFrom, includesTo })),
          },
  };
}
