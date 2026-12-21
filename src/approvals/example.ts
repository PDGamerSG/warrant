// A second fictional approval, to try setting one up without any data of your own: a
// van with all 22 cases, where crossing targets have a braking threshold of their own.

import { ALL_GROUPS, casesFor, limitFor } from '../engine/regulation';
import { RUN_COLUMNS } from '../evidence/run-row';
import { csvLine } from '../evidence/table';
import { SOFTWARE_COLUMNS, type ApprovalDraft } from './setup';

const VARIANT = 'Sample van, 2.0 L, RHD';
const PLAN = 'TP-VAN-01';
const BUILD = 'VAN-SW-2026.1';
const DECLARED = ['System engineer (sample)', '2026-01-19'] as const;

const SOFTWARE: string[][] = [
  ['aeb.car_ttc_s', 'value', 'Brake threshold, cars', 's', '1.3', 'car', '0.8', '2', '0.05', '', 'seconds before impact at which braking for a car starts', ...DECLARED, 'Function split FS-12 (sample): read by the car-target branch only.', '', 'brake_start'],
  ['aeb.crossing_ttc_s', 'value', 'Brake threshold, crossing', 's', '1.0', 'pedestrian; bicycle', '0.6', '1.6', '0.05', '', 'seconds before impact at which braking for a pedestrian or bicycle starts', ...DECLARED, 'Function split FS-12 (sample): read by the crossing-target branch only.', '', 'brake_start'],
  ['aeb.warn_lead_s', 'value', 'Warning lead time', 's', '2.2', 'yes', '1', '3.2', '0.1', '', 'seconds before impact at which the driver is warned', '', '', '', '', 'warning'],
  ['aeb.max_speed_kph', 'value', 'Highest active speed', 'km/h', '80', 'yes', '40', '130', '5', 'yes', 'speed up to which emergency braking is active', '', '', '', '', ''],
  ['aeb-ctrl', 'component', 'Braking controller', '', '7.2.0', 'yes', '', '', '', '', '', '', '', '', 'UN R13-H', ''],
  ['camera-fw', 'component', 'Camera software', '', '3.0.4', 'yes', '', '', '', '', '', '', '', '', 'UN R79', ''],
  ['nav-app', 'component', 'Navigation app', '', '12.1', 'no', '', '', '', '', '', ...DECLARED, 'Interface review IR-40 (sample): no signal to the braking controller.', '', ''],
];

/** Two passing runs for each case, measured a little inside the tolerance. */
function exampleRuns(): string[][] {
  let n = 0;
  return casesFor('N1', ALL_GROUPS).flatMap((c) =>
    [0.4, 0.8].map((inside) => {
      n += 1;
      const subject = c.subjectSpeed.nominal + (c.subjectSpeed.plus > 0 ? inside : -inside);
      const target = c.targetSpeed ? c.targetSpeed.nominal - (c.targetSpeed.minus > 0.5 ? 0.4 : 0.1) : null;
      const limit = limitFor(c, { subjectSpeed: subject, targetSpeed: target }) ?? 0;
      const row: Record<(typeof RUN_COLUMNS)[number], string> = {
        case: c.id,
        build: BUILD,
        variant: VARIANT,
        test_plan: PLAN,
        subject_kph: subject.toFixed(1),
        target_kph: target === null ? '' : target.toFixed(1),
        load: c.load,
        lateral_offset_m: '0.05',
        approach_s: '3.0',
        ttc_start_s: '4.5',
        surface: 'dry',
        slope_pct: '0.4',
        ambient_c: '14',
        light_lux: '18000',
        fuel_pct: '85',
        impact_kph: limit > 0 ? String(Math.round(limit / 3)) : '0',
        warning_timing: 'pass',
        warning_modes: 'pass',
        braking_demand: 'pass',
        activation: 'pass',
        date: '2026-04-21',
        source: `SAMPLE-VAN-${String(n).padStart(3, '0')}`,
        brake_ttc_s: '',
        warning_ttc_s: '',
      };
      return RUN_COLUMNS.map((column) => row[column]);
    }),
  );
}

const table = (columns: readonly string[], rows: string[][]) => [columns, ...rows].map(csvLine).join('\n');

export function exampleApproval(): ApprovalDraft {
  return {
    name: 'Sample N1 van AEBS approval (fictional)',
    approvalNumber: '',
    category: 'N1',
    groups: [...ALL_GROUPS],
    vehicleVariant: VARIANT,
    testPlanRevision: PLAN,
    rxswin: 'R152-SAMPLE-0100',
    build: BUILD,
    software: table(SOFTWARE_COLUMNS, SOFTWARE),
    runs: table(RUN_COLUMNS, exampleRuns()),
  };
}
