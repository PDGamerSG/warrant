// Was the software a run names really on the car? A lab can record how long before impact
// braking began and the warning came. Both are values of the software. When what was measured
// lies closer to the approved software than to the one the run names, the car may have been
// driven before it was updated. No tolerance is assumed, and no run is judged here: a person
// is asked before such a run is stored.
//
// A measured start of braking is not the value set in the software: brakes need time to act, and
// one car brakes at other times in other tests. So the time is first put beside earlier runs of
// the same test on approved software, when there are any. See docs/real-runs.md.

import { influencesGroup } from '../engine/evaluate';
import { groupOfCase } from '../engine/regulation';
import type { Build, MeasuredAs, ParameterDef, TestCase, TestRun } from '../engine/types';
import { withUnit } from '../view/format';

export interface SoftwareDoubt {
  ref: string;
  caseId: string;
  /** The software the run names. */
  buildId: string;
  what: 'Braking began' | 'The warning came';
  measured: string;
  label: string;
  /** The value of the software the run names, and of the approved one that fits better. */
  named: string;
  approved: string;
  approvedBuildId: string;
  /** What earlier runs of this test on approved software measured. Null when none has the time: then only the set values are compared. */
  earlier: { runs: number; mean: string; expected: string } | null;
}

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const short = (value: number) => Number(value.toFixed(2));

const MEASURED: Record<MeasuredAs, { what: SoftwareDoubt['what']; of: (run: TestRun) => number | undefined }> = {
  'brake-start': { what: 'Braking began', of: (run) => run.setup.brakeStartTtcS },
  warning: { what: 'The warning came', of: (run) => run.setup.warningTtcS },
};

export function softwareDoubts(
  run: TestRun,
  testCase: TestCase,
  parameters: readonly ParameterDef[],
  approved: readonly Build[],
  /** Runs Warrant holds already. */
  held: readonly TestRun[] = [],
): SoftwareDoubt[] {
  const known = held.filter((r) => r.caseId === run.caseId && r.id !== run.id && r.buildId !== run.buildId && approved.some((b) => b.id === r.buildId));
  return parameters.flatMap((p): SoftwareDoubt[] => {
    if (!p.measuredAs || !influencesGroup(p.influences, groupOfCase(testCase))) return [];
    const { what, of } = MEASURED[p.measuredAs];
    const measured = of(run);
    const named = run.parameterSnapshot[p.key];
    if (measured === undefined || typeof named !== 'number') return [];
    // How far from the set value this test measures on approved software.
    const shifts = known.flatMap((r) => {
      const [time, set] = [of(r), r.parameterSnapshot[p.key]];
      return time === undefined || typeof set !== 'number' ? [] : [time - set];
    });
    const shift = shifts.length > 0 ? mean(shifts) : 0;
    const off = (value: number) => Number(Math.abs(measured - shift - value).toFixed(6));
    const [closest] = approved
      .flatMap((b) => {
        const value = b.parameters[p.key];
        return b.id !== run.buildId && typeof value === 'number' ? [{ b, value }] : [];
      })
      .sort((x, y) => off(x.value) - off(y.value));
    if (!closest || off(closest.value) >= off(named)) return [];
    return [
      {
        ref: run.source.ref,
        caseId: run.caseId,
        buildId: run.buildId,
        what,
        measured: withUnit(measured, p.unit),
        label: p.label,
        named: withUnit(named, p.unit),
        approved: withUnit(closest.value, p.unit),
        approvedBuildId: closest.b.id,
        earlier: shifts.length > 0 ? { runs: shifts.length, mean: withUnit(short(closest.value + shift), p.unit), expected: withUnit(short(named + shift), p.unit) } : null,
      },
    ];
  });
}

/** What the measured time was compared with, in one sentence. */
export const comparedWith = (d: SoftwareDoubt): string =>
  d.earlier
    ? `On the approved software (${d.approved}), ${d.earlier.runs === 1 ? 'the earlier run' : `${d.earlier.runs} earlier runs`} of this test measured ${d.earlier.mean}${d.earlier.runs === 1 ? '' : ' on average'}. With ${d.named}, about ${d.earlier.expected} was to be expected.`
    : `That fits the approved software (${d.approved}) better than this build (${d.named}). No earlier run of this test has the time, so only the set values are compared.`;
