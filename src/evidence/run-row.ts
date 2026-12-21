// Parses pasted test-result rows into runs. This only checks the format and
// value ranges; whether the run counts for a case is the engine's decision.

import type { Build, CheckId, LoadState, MeasuredSetup, TestCase, TestRun } from '../engine/types';
import { csvLine, isRealDate, parseTable } from './table';

export const RUN_COLUMNS = [
  'case',
  'build',
  'variant',
  'test_plan',
  'subject_kph',
  'target_kph',
  'load',
  'lateral_offset_m',
  'approach_s',
  'ttc_start_s',
  'surface',
  'slope_pct',
  'ambient_c',
  'light_lux',
  'fuel_pct',
  'impact_kph',
  'warning_timing',
  'warning_modes',
  'braking_demand',
  'activation',
  'date',
  'source',
  'brake_ttc_s',
  'warning_ttc_s',
] as const;

export type RunColumn = (typeof RUN_COLUMNS)[number];
/** Measured times that a lab may leave out. They are the last columns. */
export const OPTIONAL_RUN_COLUMNS: readonly RunColumn[] = ['brake_ttc_s', 'warning_ttc_s'];
type Column = RunColumn;

const BOOLEAN_CHECKS: Array<[Column, CheckId]> = [
  ['warning_timing', 'warning-timing'],
  ['warning_modes', 'warning-modes'],
  ['braking_demand', 'braking-demand'],
  ['activation', 'activation'],
];

const NUMBERS: Partial<Record<Column, [number, number]>> = {
  subject_kph: [0, 200],
  target_kph: [0, 200],
  lateral_offset_m: [-2, 2],
  approach_s: [0, 120],
  ttc_start_s: [0, 60],
  slope_pct: [-20, 20],
  ambient_c: [-40, 60],
  light_lux: [0, 200000],
  fuel_pct: [0, 100],
  impact_kph: [0, 200],
  brake_ttc_s: [0, 20],
  warning_ttc_s: [0, 20],
};

const SOURCE_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{2,59}$/;

export interface ParseContext {
  /** The cases of the approval. */
  cases: TestCase[];
  /** Builds a run may name; the run takes its parameter and component snapshot from the build. */
  builds: Build[];
  /** Today as YYYY-MM-DD; later run dates are rejected. */
  today: string;
}

type ParsedRun = { ok: true; run: TestRun } | { ok: false; errors: string[] };
export type ParsedRuns = { ok: true; runs: TestRun[] } | { ok: false; errors: string[] };

/** Run ids come from the lab report reference, so the same row imports once. */
export const runIdFor = (sourceRef: string) => `run-${sourceRef}`;

/** Most rows one paste may hold: more than a full test programme of one approval. */
export const MAX_ROWS = 100;

/**
 * Reads one or more pasted rows. Either every row is usable, or nothing is returned
 * but the list of what to correct, each with its row when there are several.
 */
export function parseRunRows(text: string, ctx: ParseContext): ParsedRuns {
  const table = parseTable(text, RUN_COLUMNS, { max: MAX_ROWS, empty: 'Paste at least one result row.', optional: OPTIONAL_RUN_COLUMNS, tail: OPTIONAL_RUN_COLUMNS.length });
  if (!table.ok) return table;

  const many = table.rows.length > 1;
  const errors: string[] = [];
  const runs: TestRun[] = [];
  const seen = new Map<string, number>();
  for (const row of table.rows) {
    const parsed = toRun(row.value, ctx);
    const at = many ? `Row ${row.line}, ` : '';
    if (!parsed.ok) {
      errors.push(...parsed.errors.map((e) => `${at}${e}`));
      continue;
    }
    const before = seen.get(parsed.run.source.ref);
    if (before !== undefined) errors.push(`Rows ${before} and ${row.line} have the same source, ${parsed.run.source.ref}. Each run needs its own.`);
    seen.set(parsed.run.source.ref, row.line);
    runs.push(parsed.run);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, runs };
}

function toRun(value: (c: Column) => string, ctx: ParseContext): ParsedRun {
  const errors: string[] = [];

  const caseId = value('case');
  const testCase = ctx.cases.find((c) => c.id === caseId);
  if (!testCase) errors.push(`case: ${caseId || '(empty)'} is not a test of this approval.`);

  const buildId = value('build');
  const b = ctx.builds.find((x) => x.id === buildId);
  if (!b) errors.push(`build: ${buildId || '(empty)'} is not a build Warrant knows.`);

  const variant = value('variant');
  if (!variant || variant.length > 128) errors.push('variant: required, at most 128 characters.');
  const testPlan = value('test_plan');
  if (!testPlan || testPlan.length > 64) errors.push('test_plan: required, at most 64 characters.');

  const num = (c: Column, optional = false): number | null => {
    const raw = value(c);
    if (optional && raw === '') return null;
    const [lo, hi] = NUMBERS[c]!;
    const n = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(n) || n < lo || n > hi) {
      errors.push(`${c}: expected a number from ${lo} to ${hi}, got "${raw}".`);
      return null;
    }
    return n;
  };

  const subjectSpeed = num('subject_kph');
  const targetSpeed = num('target_kph', true);
  if (testCase?.targetSpeed && value('target_kph') === '') errors.push('target_kph: required for a moving-target case.');

  const load = value('load');
  if (load !== 'max-mass' && load !== 'running-order') {
    errors.push(`load: expected max-mass or running-order, got "${load}".`);
  } else if (testCase && testCase.load !== load) {
    errors.push(`load: ${testCase.id} is a ${testCase.load} case, got ${load}.`);
  }

  const lateralOffsetM = num('lateral_offset_m');
  const straightApproachS = num('approach_s');
  const ttcAtFunctionalStartS = num('ttc_start_s');

  const surface = value('surface').toLowerCase();
  if (surface !== 'dry' && surface !== 'wet') errors.push(`surface: expected dry or wet, got "${value('surface')}".`);

  const slopePercent = num('slope_pct');
  const ambientC = num('ambient_c');
  const lightLux = num('light_lux');
  const fuelPercent = num('fuel_pct');
  const impactSpeed = num('impact_kph');
  const brakeStartTtcS = num('brake_ttc_s', true);
  const warningTtcS = num('warning_ttc_s', true);
  // Stored as DECIMAL(5,1); a finer value would be rounded and could flip the impact check.
  if (impactSpeed !== null && !/^\d+(\.\d)?$/.test(value('impact_kph'))) {
    errors.push(`impact_kph: use at most one decimal place, got "${value('impact_kph')}".`);
  }

  const checks = BOOLEAN_CHECKS.map(([column, check]) => {
    const raw = value(column).toLowerCase();
    if (raw !== 'pass' && raw !== 'fail') errors.push(`${column}: expected pass or fail, got "${value(column)}".`);
    return { check, passed: raw === 'pass' };
  });

  const date = value('date');
  if (!isRealDate(date)) errors.push(`date: expected a date as YYYY-MM-DD, got "${date}".`);
  else if (date > ctx.today) errors.push(`date: ${date} is after today.`);

  const source = value('source');
  if (!SOURCE_REF.test(source)) {
    errors.push('source: use 3 to 60 letters, digits, dots, dashes or underscores, starting with a letter or digit.');
  }

  if (errors.length > 0 || !testCase || !b) return { ok: false, errors };

  const setup: MeasuredSetup = {
    subjectSpeed: subjectSpeed!,
    targetSpeed,
    load: load as LoadState,
    lateralOffsetM: lateralOffsetM!,
    straightApproachS: straightApproachS!,
    ttcAtFunctionalStartS: ttcAtFunctionalStartS!,
    surface: surface as 'dry' | 'wet',
    slopePercent: slopePercent!,
    ambientC: ambientC!,
    lightLux: lightLux!,
    fuelPercent: fuelPercent!,
    ...(brakeStartTtcS !== null && { brakeStartTtcS }),
    ...(warningTtcS !== null && { warningTtcS }),
  };
  return {
    ok: true,
    run: {
      id: runIdFor(source),
      caseId: testCase.id,
      buildId: b.id,
      vehicleVariant: variant,
      testPlanRevision: testPlan,
      parameterSnapshot: { ...b.parameters },
      componentSnapshot: { ...b.components },
      setup,
      impactSpeed: impactSpeed!,
      checks,
      date,
      source: { ref: source },
    },
  };
}

interface ExampleOptions {
  buildId: string;
  date: string;
  vehicleVariant: string;
  testPlanRevision: string;
}

/** A header and one row on the given build: stationary car, 40 km/h, fully loaded, every check passed. */
function exampleRow(opts: ExampleOptions, over: Partial<Record<Column, string>>): string {
  const row: Record<Column, string> = {
    case: 'stat-mm-40',
    build: opts.buildId,
    variant: opts.vehicleVariant,
    test_plan: opts.testPlanRevision,
    subject_kph: '39.4',
    target_kph: '',
    load: 'max-mass',
    lateral_offset_m: '0.05',
    approach_s: '3.1',
    ttc_start_s: '4.5',
    surface: 'dry',
    slope_pct: '0.3',
    ambient_c: '16',
    light_lux: '23000',
    fuel_pct: '80',
    impact_kph: '0',
    warning_timing: 'pass',
    warning_modes: 'pass',
    braking_demand: 'pass',
    activation: 'pass',
    date: opts.date,
    source: '',
    brake_ttc_s: '',
    warning_ttc_s: '',
    ...over,
  };
  return `${RUN_COLUMNS.join(',')}\n${csvLine(RUN_COLUMNS.map((c) => row[c]))}`;
}

/** Numbered after the build, so each new revision can take its own sample run. */
const numbered = (name: string, buildId: string) => `${name}-${/\d+$/.exec(buildId)?.[0] ?? '0101'}`;

/** A failed run for the demo: a 12 km/h impact where the limit is 0. */
export const exampleFailedRow = (opts: ExampleOptions): string => exampleRow(opts, { impact_kph: '12', source: numbered('SAMPLE-LAB', opts.buildId) });

/** A passed run for the demo that names the new software, but braked when the approved one does. */
export const exampleOldSoftwareRow = (opts: ExampleOptions): string =>
  exampleRow(opts, { case: 'mov-mm-30', subject_kph: '30.6', target_kph: '19.4', brake_ttc_s: '1.21', warning_ttc_s: '2.02', source: numbered('SAMPLE-TRACK-OLD', opts.buildId) });
