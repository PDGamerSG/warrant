import { ALL_GROUPS, failedShareLimit } from './regulation';
import type { CaseResult, RunCounts, TestGroup } from './types';

/**
 * New passing runs that would close every open case: two per case (R152 6.10.1),
 * or one where a passing run already matches. A case on hold counts the runs it
 * still needs once its failures are resolved, so a failed run never lowers the total.
 */
export function runsNeeded(cases: readonly CaseResult[]): number {
  return cases.reduce((sum, c) => sum + c.runsNeeded, 0);
}

export interface FailedShare {
  group: TestGroup;
  performed: number;
  failed: number;
  percent: number;
  /** Largest permitted share in per cent. */
  limit: number;
  aboveLimit: boolean;
}

/** The test groups with failed runs, against the limit of R152 6.10.1. */
export function failedShares(counts: RunCounts): FailedShare[] {
  return ALL_GROUPS.flatMap((group) => {
    const c = counts[group];
    if (!c || c.failed === 0) return [];
    const percent = (c.failed / c.performed) * 100;
    const limit = failedShareLimit(group);
    return [{ group, ...c, percent, limit, aboveLimit: percent > limit }];
  });
}
