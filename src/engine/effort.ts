import type { CaseResult } from './types';

/**
 * New passing runs that would close every open case: two per case (R152 6.10.1),
 * or one where a passing run already matches. A case on hold counts the runs it
 * still needs once its failures are resolved, so a failed run never lowers the total.
 */
export function runsNeeded(cases: readonly CaseResult[]): number {
  return cases.reduce((sum, c) => sum + c.runsNeeded, 0);
}
