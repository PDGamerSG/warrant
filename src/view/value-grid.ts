// The value map as a grid: a row for each test, a column for each range of values. And what
// a changed value means for the car, in one plain sentence.

import type { CaseState } from '../engine/types';
import type { MapCase, MapView } from './map-view';

export interface GridCell {
  state: CaseState;
  stateLabel: string;
  runs: number;
  /** What the cell says without its colour. */
  mark: string;
}

export interface ValueGrid {
  rows: Array<{ caseId: string; cells: GridCell[] }>;
  /** Tests with the same answer at every value, counted instead of listed. */
  same: Array<{ state: CaseState; stateLabel: string; tests: number }>;
}

/** Fewer than this are shown as rows, so that a short list stays complete. */
const WORTH_FOLDING = 3;

function markOf({ state, runs }: Pick<MapCase, 'state' | 'runs'>): string {
  if (state === 'carried-forward') return '✓';
  if (state === 'carried-forward-under-assumption') return '≈';
  return state === 'needs-evidence' ? `+${runs}` : state === 'on-hold' ? '!' : '?';
}

export function valueGrid(map: Pick<MapView, 'segments'>): ValueGrid {
  const rows = Object.keys(map.segments[0]?.cases ?? {}).map((caseId) => ({
    caseId,
    cells: map.segments.map((s): GridCell => {
      const { state, stateLabel, runs } = s.cases[caseId]!;
      return { state, stateLabel, runs, mark: markOf({ state, runs }) };
    }),
  }));
  const still = rows.filter((r) => r.cells.every((c) => c.mark === r.cells[0]!.mark));
  const same = [...new Set(still.map((r) => r.cells[0]!.state))]
    .map((state) => {
      const of = still.filter((r) => r.cells[0]!.state === state);
      return { state, stateLabel: of[0]!.cells[0]!.stateLabel, tests: of.length };
    })
    .filter((s) => s.tests >= WORTH_FOLDING);
  const folded = new Set(same.map((s) => s.state));
  return { rows: rows.filter((r) => !(still.includes(r) && folded.has(r.cells[0]!.state))), same };
}

const BEFORE_IMPACT = /^seconds before impact at which (.+)$/;

/** Null when nothing moves, or when Warrant cannot tell which way. */
export function plainChange({ meaning, unit, current }: Pick<MapView, 'meaning' | 'unit' | 'current'>, to: number): string | null {
  const what = BEFORE_IMPACT.exec(meaning)?.[1];
  if (!what || current === null || !Number.isFinite(to) || to === current) return null;
  return `${what[0]!.toUpperCase()}${what.slice(1)} ${to} ${unit} before impact instead of ${current} ${unit}, so ${to < current ? 'later' : 'earlier'}.`;
}
