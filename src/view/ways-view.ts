import { waysToClose } from '../engine/ways';
import type { EvaluateInput } from '../engine/evaluate';
import { caseLabel } from '../engine/regulation';
import type { UpdateResult } from '../engine/types';

export interface WaysView {
  studies: Array<{ parameter: string; label: string; range: string; cases: string[]; runsSaved: number }>;
  without: Array<{ label: string; runsNeeded: number }>;
}

/** What would close the open cases besides driving every run, with names instead of keys. */
export function toWaysView(input: EvaluateInput, result: UpdateResult): WaysView {
  const ways = waysToClose(input, result);
  const named = (key: string) => [...input.parameters, ...input.components].find((d) => d.key === key)?.label ?? key;
  const cases = new Map(input.approval.cases.map((c) => [c.id, caseLabel(c)]));
  return {
    studies: ways.studies.map((s) => {
      const unit = input.parameters.find((p) => p.key === s.parameter)?.unit;
      return {
        parameter: s.parameter,
        label: named(s.parameter),
        range: `${s.lo} to ${s.hi}${unit ? ` ${unit}` : ''}`,
        cases: s.caseIds.map((id) => cases.get(id) ?? id),
        runsSaved: s.runsSaved,
      };
    }),
    // Leaving a change out is worth a line only where it saves runs.
    without: ways.without.filter((w) => w.runsNeeded < ways.runsNeeded).map((w) => ({ label: named(w.key), runsNeeded: w.runsNeeded })),
  };
}
