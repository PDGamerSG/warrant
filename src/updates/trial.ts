// The answer for a change nobody has saved: the approved software with the change applied,
// decided by the same rule as a stored update.

import { catalogInput, today, type Catalog, type StoredEvidence } from '../approvals/catalog';
import { runsNeeded } from '../engine/effort';
import { evaluateUpdate, type EvaluateInput } from '../engine/evaluate';
import { applyChange, type BuildChange } from '../engine/revision';
import type { CaseState, UpdateResult } from '../engine/types';
import { toUpdateView, type UpdateView } from '../view/update-view';

export interface Trial {
  input: EvaluateInput;
  result: UpdateResult;
  view: UpdateView;
}

export function decideChange(catalog: Catalog, stored: StoredEvidence, change: BuildChange, asOf: string = today()): Trial {
  // The highest number: nothing was driven with this build, and it comes after everything that was.
  const build = applyChange(catalog.baseline, change, 'not-saved', Number.MAX_SAFE_INTEGER);
  const revision = { revision: 1, buildId: build.id, buildSeq: build.seq, parameters: build.parameters, components: build.components };
  const input = catalogInput(catalog, 'not-saved', revision, {}, stored, asOf);
  const result = evaluateUpdate(input);
  return { input, result, view: toUpdateView(result, input) };
}

/** What a page or an agent shows of it. */
export interface TrialView {
  headline: string;
  changes: string[];
  kept: number;
  /** How many of those rest on an assumption. */
  assumed: number;
  total: number;
  runsNeeded: number;
  onHold: number;
  activationRangeChanged: boolean;
  open: Array<{ caseId: string; caseLabel: string; state: CaseState; stateLabel: string; why: string }>;
  /** Who declared that a changed item does not affect every braking test. */
  declarations: UpdateView['declarations'];
}

/** How far a number of tests that still count rests on assumptions, in one sentence. Null when it rests on driven runs alone. */
export function restsOnAssumptions(kept: number, assumed: number): string | null {
  if (assumed === 0) return null;
  const which = assumed === kept ? (kept === 1 ? 'This test counts' : `All ${kept} of these tests count`) : `${assumed} of these ${kept} tests ${assumed === 1 ? 'counts' : 'count'}`;
  return `${which} because an engineer accepted an assumption, not because of runs on the new values.`;
}

export function trialView({ result, view }: Trial): TrialView {
  const open = view.rows.filter((r) => !r.state.startsWith('carried-forward'));
  return {
    headline: view.headline,
    changes: [...view.changes, ...view.componentChanges].map((c) => `${c.label}: ${c.from} to ${c.to}`),
    kept: view.rows.length - open.length,
    assumed: result.counts['carried-forward-under-assumption'],
    total: view.rows.length,
    runsNeeded: runsNeeded(result.cases),
    onHold: result.counts['on-hold'],
    activationRangeChanged: view.activationRangeChanged,
    open: open.map(({ caseId, caseLabel, state, stateLabel, why }) => ({ caseId, caseLabel, state, stateLabel, why })),
    declarations: view.declarations,
  };
}
