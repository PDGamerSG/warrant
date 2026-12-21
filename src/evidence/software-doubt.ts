// Was the software a run names really on the car? A lab can record how long before impact
// braking began and the warning came. Both are values of the software. When what was measured
// lies closer to the approved software than to the one the run names, the car may have been
// driven before it was updated. No tolerance is assumed, and no run is judged here: a person
// is asked before such a run is stored.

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
}

const MEASURED: Record<MeasuredAs, { what: SoftwareDoubt['what']; of: (run: TestRun) => number | undefined }> = {
  'brake-start': { what: 'Braking began', of: (run) => run.setup.brakeStartTtcS },
  warning: { what: 'The warning came', of: (run) => run.setup.warningTtcS },
};

export function softwareDoubts(run: TestRun, testCase: TestCase, parameters: readonly ParameterDef[], approved: readonly Build[]): SoftwareDoubt[] {
  return parameters.flatMap((p): SoftwareDoubt[] => {
    if (!p.measuredAs || !influencesGroup(p.influences, groupOfCase(testCase))) return [];
    const { what, of } = MEASURED[p.measuredAs];
    const measured = of(run);
    const named = run.parameterSnapshot[p.key];
    if (measured === undefined || typeof named !== 'number') return [];
    const off = (value: number) => Number(Math.abs(measured - value).toFixed(6));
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
      },
    ];
  });
}
