// Real test runs for the preview: when five cars began to brake, in seconds before impact. They are
// the runs of cars A to E with a car as the target in test/evidence/real-runs.csv, which names the
// report and the page of each. A test compares the two.

import { softwareDoubts } from '../src/evidence/software-doubt';
import { MODELED_CASES } from '../src/engine/regulation';
import type { Build, ParameterDef, TestRun } from '../src/engine/types';
import { SAMPLE_CATALOG, SAMPLE_RUNS } from '../src/sample/aeb-sample';

export interface RealTest {
  car: string;
  /** What stands or drives ahead, and the speed of the car. */
  ahead: string;
  mph: number;
  /** One time for each run, in the order of the report. */
  brakeStart: readonly number[];
}

export const REAL_TESTS: readonly RealTest[] = [
  { car: 'A', ahead: 'Standing car', mph: 25, brakeStart: [0.99, 0.98, 0.98, 0.96, 0.98, 0.99, 1.02] },
  { car: 'A', ahead: 'Slower car', mph: 25, brakeStart: [0.78, 0.78, 0.82, 0.85, 0.82, 0.80, 0.77] },
  { car: 'A', ahead: 'Slower car', mph: 45, brakeStart: [1.12, 0.96, 1.01, 1.01, 0.98, 1.02, 0.99] },
  { car: 'A', ahead: 'Braking car', mph: 35, brakeStart: [0.77, 0.78, 0.78, 0.80, 0.84, 0.82, 0.74] },
  { car: 'B', ahead: 'Slower car', mph: 25, brakeStart: [0.78, 0.85, 0.74, 0.69, 0.79, 0.78, 0.75] },
  { car: 'B', ahead: 'Slower car', mph: 45, brakeStart: [1.04, 1.04, 1.05, 1.11, 1.09, 1.00, 1.03] },
  { car: 'B', ahead: 'Braking car', mph: 35, brakeStart: [0.86, 1.05, 0.88] },
  { car: 'C', ahead: 'Standing car', mph: 25, brakeStart: [0.86, 0.85, 0.81, 0.85, 0.82, 0.79, 0.84] },
  { car: 'C', ahead: 'Slower car', mph: 25, brakeStart: [0.63, 0.69, 0.69, 0.69, 0.69, 0.71, 0.75] },
  { car: 'C', ahead: 'Slower car', mph: 45, brakeStart: [1.14, 1.19, 1.13, 1.14, 1.19, 1.12, 1.12] },
  { car: 'C', ahead: 'Braking car', mph: 35, brakeStart: [1.13, 1.04, 1.01, 1.08, 0.98, 1.12, 1.06] },
  { car: 'D', ahead: 'Standing car', mph: 25, brakeStart: [0.81, 0.93, 0.89, 0.92, 0.96, 0.91, 0.97] },
  { car: 'D', ahead: 'Slower car', mph: 25, brakeStart: [0.60, 0.66, 0.69, 0.66, 0.70, 0.74, 0.63] },
  { car: 'D', ahead: 'Slower car', mph: 45, brakeStart: [1.50, 1.56, 1.47, 1.57, 1.53, 1.53, 1.58] },
  { car: 'D', ahead: 'Braking car', mph: 35, brakeStart: [1.01, 1.11, 0.97, 0.97, 1.04, 1.17, 0.94] },
  { car: 'E', ahead: 'Standing car', mph: 25, brakeStart: [0.70, 0.73, 0.76, 0.73, 0.71, 0.79, 0.74] },
  { car: 'E', ahead: 'Slower car', mph: 25, brakeStart: [0.72, 0.73, 0.70, 0.67, 0.66, 0.67, 0.67] },
  { car: 'E', ahead: 'Slower car', mph: 45, brakeStart: [0.83, 0.87, 0.89, 0.95, 0.84, 0.86, 0.90] },
  { car: 'E', ahead: 'Braking car', mph: 35, brakeStart: [0.99, 0.94, 1.04, 1.00, 0.96, 0.93, 1.00] },
];

const KEY = 'brake';
const TEST = MODELED_CASES.find((c) => c.id === 'stat-mm-40')!;
const APPROVED: Build = { ...SAMPLE_CATALOG.baseline, parameters: { [KEY]: 1.2 } };
const PARAMETERS: ParameterDef[] = [{ key: KEY, label: 'Brake threshold', unit: 's', influences: null, measuredAs: 'brake-start' }];
const run = (id: string, buildId: string, set: number, time: number): TestRun => ({
  ...SAMPLE_RUNS[0]!,
  id,
  caseId: TEST.id,
  buildId,
  parameterSnapshot: { [KEY]: set },
  setup: { ...SAMPLE_RUNS[0]!.setup, brakeStartTtcS: time },
});

/**
 * Nobody updated the car, but the lab's table names software that brakes 0.1 s later. Whether
 * Warrant asks about run `i`, when it holds two other runs of the same test.
 */
export function asks({ brakeStart: times }: RealTest, i: number): boolean {
  const others = [times[(i + 1) % times.length]!, times[(i + 2) % times.length]!];
  const held = others.map((time, j) => run(`held-${j}`, APPROVED.id, 1.2, time));
  return softwareDoubts(run('new', 'not-installed', 1.1, times[i]!), TEST, PARAMETERS, [APPROVED], held).length > 0;
}
