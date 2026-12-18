// Parses one pasted test-result row into a run. This only checks the format and
// value ranges; whether the run counts for a case is the engine's decision.

import { MODELED_CASES } from '../engine/regulation';
import type { Build, CheckId, LoadState, MeasuredSetup, TestRun } from '../engine/types';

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
] as const;

type Column = (typeof RUN_COLUMNS)[number];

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
};

const SOURCE_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{2,59}$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface ParseContext {
  /** Builds a run may name; the run takes its parameter and component snapshot from the build. */
  builds: Build[];
  /** Today as YYYY-MM-DD; later run dates are rejected. */
  today: string;
}

export type ParsedRun = { ok: true; run: TestRun } | { ok: false; errors: string[] };

/** Run ids come from the lab report reference, so the same row imports once. */
export const runIdFor = (sourceRef: string) => `run-${sourceRef}`;

/** Splits one CSV or TSV line. CSV fields may be quoted; "" inside quotes is a quote. */
function splitLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t');
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(field);
      field = '';
    } else field += ch;
  }
  out.push(field);
  return out;
}

function isRealDate(s: string): boolean {
  const m = DATE.exec(s);
  if (!m) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function parseRunRow(text: string, ctx: ParseContext): ParsedRun {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { ok: false, errors: ['Paste one result row.'] };

  const first = splitLine(lines[0]!).map((v) => v.trim());
  const hasHeader = first[0]?.toLowerCase() === 'case';
  const dataLines = hasHeader ? lines.slice(1) : lines;
  if (dataLines.length !== 1) {
    return { ok: false, errors: [dataLines.length === 0 ? 'Paste one result row.' : `Paste one result row; found ${dataLines.length}.`] };
  }

  const header = hasHeader ? first.map((h) => h.toLowerCase()) : [...RUN_COLUMNS];
  if (hasHeader) {
    const errors = [
      ...RUN_COLUMNS.filter((c) => !header.includes(c)).map((c) => `Missing column: ${c}.`),
      ...header.filter((h) => !(RUN_COLUMNS as readonly string[]).includes(h)).map((h) => `Unknown column: ${h}.`),
    ];
    if (errors.length > 0) return { ok: false, errors };
  }

  const cells = splitLine(dataLines[0]!).map((v) => v.trim());
  if (cells.length !== header.length) {
    return {
      ok: false,
      errors: [
        hasHeader
          ? `Expected ${header.length} values to match the header, found ${cells.length}.`
          : `Expected ${RUN_COLUMNS.length} values in the documented order, found ${cells.length}.`,
      ],
    };
  }
  const value = (c: Column) => cells[header.indexOf(c)] ?? '';
  return toRun(value, ctx);
}

function toRun(value: (c: Column) => string, ctx: ParseContext): ParsedRun {
  const errors: string[] = [];

  const caseId = value('case');
  const testCase = MODELED_CASES.find((c) => c.id === caseId);
  if (!testCase) errors.push(`case: ${caseId || '(empty)'} is not a modeled case.`);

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

const csvField = (v: string) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * A header and one row for the demo: stationary 40 km/h at maximum mass on the given
 * build, every boolean check passed, but a 12 km/h impact where the limit is 0.
 */
export function exampleFailedRow(opts: {
  buildId: string;
  date: string;
  vehicleVariant: string;
  testPlanRevision: string;
}): string {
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
    impact_kph: '12',
    warning_timing: 'pass',
    warning_modes: 'pass',
    braking_demand: 'pass',
    activation: 'pass',
    date: opts.date,
    // Numbered after the build, so each new revision can take its own sample run.
    source: `SAMPLE-LAB-${/\d+$/.exec(opts.buildId)?.[0] ?? '0101'}`,
  };
  return `${RUN_COLUMNS.join(',')}\n${RUN_COLUMNS.map((c) => csvField(row[c])).join(',')}`;
}
