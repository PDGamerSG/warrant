import type { CaseResult } from './types';

/**
 * New passing runs that would close every case that needs evidence: two per case
 * (R152 6.10), or one where a passing run already matches. Cases on hold are not
 * counted, because a documented resolution may release them without a run.
 */
export function runsNeeded(cases: readonly CaseResult[]): number {
  return cases
    .filter((c) => c.state === 'needs-evidence')
    .reduce((sum, c) => sum + (c.reason === 'second-run-needed' ? 1 : 2), 0);
}
