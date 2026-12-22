import { describe, expect, it } from 'vitest';
import { checkResults } from '../../src/engine/evaluate';
import { MODELED_CASES } from '../../src/engine/regulation';
import { RUN_COLUMNS, exampleFailedRow, parseRunRows } from '../../src/evidence/run-row';
import { build } from '../helpers';

const target = build('U-102-b1003', { 'aeb.ttc_brake_s': 0.9 });
const ctx = { cases: MODELED_CASES, builds: [target], today: '2026-12-07' };
/** The only row of a paste, or the errors. */
const parseRunRow = (text: string, c: typeof ctx) => {
  const r = parseRunRows(text, c);
  return r.ok ? { ok: true as const, run: r.runs[0]! } : r;
};
const VARIANT = 'Sample hatchback, 1.5 L, LHD';

const values: Record<string, string> = {
  case: 'stat-mm-40',
  build: 'U-102-b1003',
  variant: VARIANT,
  test_plan: 'TP-AEB-03',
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
  date: '2026-12-07',
  source: 'SAMPLE-LAB-0101',
};

const quote = (v: string) => (v.includes(',') ? `"${v}"` : v);
const csv = (over: Record<string, string> = {}, header = true) => {
  const row = RUN_COLUMNS.map((c) => quote(over[c] ?? values[c] ?? '')).join(',');
  return header ? `${RUN_COLUMNS.join(',')}\n${row}` : row;
};

const errorsOf = (text: string) => {
  const r = parseRunRow(text, ctx);
  if (r.ok) throw new Error('expected errors');
  return r.errors;
};

describe('pasted result row', () => {
  it('parses a CSV row with a header, taking the parameter snapshot from the build', () => {
    const r = parseRunRow(csv(), ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.run).toMatchObject({
      id: 'run-SAMPLE-LAB-0101',
      caseId: 'stat-mm-40',
      buildId: 'U-102-b1003',
      vehicleVariant: VARIANT,
      testPlanRevision: 'TP-AEB-03',
      impactSpeed: 12,
      date: '2026-12-07',
      source: { ref: 'SAMPLE-LAB-0101' },
    });
    expect(r.run.parameterSnapshot).toEqual(target.parameters);
    expect(r.run.componentSnapshot).toEqual(target.components);
    expect(r.run.setup).toMatchObject({ subjectSpeed: 39.4, targetSpeed: null, load: 'max-mass', surface: 'dry' });
  });

  it('reads tab-separated values in the documented order without a header', () => {
    const row = RUN_COLUMNS.map((c) => values[c]).join('\t');
    const r = parseRunRow(row, ctx);
    expect(r.ok && r.run.vehicleVariant).toBe(VARIANT);
  });

  it('accepts pass and fail in any case and ignores surrounding spaces', () => {
    const r = parseRunRow(csv({ warning_timing: ' FAIL ', activation: 'Pass' }), ctx);
    expect(r.ok && r.run.checks).toEqual([
      { check: 'warning-timing', passed: false },
      { check: 'warning-modes', passed: true },
      { check: 'braking-demand', passed: true },
      { check: 'activation', passed: true },
    ]);
  });

  it('asks for a row, and for a lab reference of its own in each', () => {
    expect(errorsOf('  ')).toEqual(['Paste at least one result row.']);
    expect(errorsOf(csv().split('\n')[0]!)).toEqual(['Paste at least one result row.']);
    expect(errorsOf(`${csv()}\n${csv({}, false)}`)).toEqual(['Rows 1 and 2 have the same source, SAMPLE-LAB-0101. Each run needs its own.']);
  });

  it('reads many rows and names the row of an error', () => {
    const two = parseRunRows(`${csv()}\n${csv({ source: 'SAMPLE-LAB-0102' }, false)}`, ctx);
    expect(two.ok && two.runs.map((r) => r.source.ref)).toEqual(['SAMPLE-LAB-0101', 'SAMPLE-LAB-0102']);
    expect(errorsOf(`${csv()}\n${csv({ source: 'SAMPLE-LAB-0102', load: 'empty' }, false)}`)).toEqual([
      'Row 2, load: expected max-mass or running-order, got "empty".',
    ]);
  });

  it('knows its own columns in another order, and rows separated by semicolons with commas in the words', () => {
    const swapped = [RUN_COLUMNS[1]!, RUN_COLUMNS[0]!, ...RUN_COLUMNS.slice(2)];
    const table = (columns: readonly string[]) => [columns.join(';'), columns.map((c) => (values[c] ?? '').replace(/^(\d+)\.(\d+)$/, '$1,$2')).join(';')].join('\n');
    expect(values.variant).toContain(', ');
    expect(parseRunRow(table(swapped), ctx)).toMatchObject({ ok: true, run: { caseId: 'stat-mm-40' } });
    // Without a header the first line is the row itself, with commas in the name of the vehicle.
    expect(parseRunRow(table(RUN_COLUMNS).split('\n')[1]!, ctx)).toMatchObject({ ok: true, run: { caseId: 'stat-mm-40' } });
  });

  it('names missing and unknown header columns', () => {
    const text = csv().replace('impact_kph', 'impact');
    expect(errorsOf(text)).toEqual(expect.arrayContaining(['Missing column: impact_kph.', 'Unknown column: impact.']));
  });

  it('takes the measured times, and does without them, with a header or not', () => {
    const times = parseRunRow(csv({ brake_ttc_s: '1.08', warning_ttc_s: '1.9' }), ctx);
    expect(times.ok && times.run.setup).toMatchObject({ brakeStartTtcS: 1.08, warningTtcS: 1.9 });
    const none = parseRunRow(csv(), ctx);
    expect(none.ok && 'brakeStartTtcS' in none.run.setup).toBe(false);
    expect(parseRunRow(csv({}, false).replace(/,,$/, ''), ctx).ok).toBe(true);
    const without = csv().replace(',brake_ttc_s,warning_ttc_s', '').replace(/,,$/, '');
    expect(parseRunRow(without, ctx).ok).toBe(true);
    expect(errorsOf(csv({ brake_ttc_s: 'early' }))).toEqual(['brake_ttc_s: expected a number from 0 to 20, got "early".']);
  });

  it('counts values in a row without a header', () => {
    expect(errorsOf(csv({}, false).replace(',SAMPLE-LAB-0101', ''))).toEqual([
      `Expected ${RUN_COLUMNS.length} values in the documented order, found ${RUN_COLUMNS.length - 1}.`,
    ]);
  });

  it('collects every invalid value with its column', () => {
    const errors = errorsOf(
      csv({ case: 'stat-mm-45', build: 'B-unknown', subject_kph: 'fast', warning_modes: 'ok', date: '2026-13-01', source: 'bad ref!' }),
    );
    expect(errors).toEqual([
      'case: stat-mm-45 is not a test of this approval.',
      'build: B-unknown is not a build Warrant knows.',
      'subject_kph: expected a number from 0 to 200, got "fast".',
      'warning_modes: expected pass or fail, got "ok".',
      'date: expected a date as YYYY-MM-DD, got "2026-13-01".',
      'source: use 3 to 60 letters, digits, dots, dashes or underscores, starting with a letter or digit.',
    ]);
  });

  it('keeps impact speed to the stored precision of one decimal place', () => {
    expect(errorsOf(csv({ impact_kph: '0.04' }))).toEqual(['impact_kph: use at most one decimal place, got "0.04".']);
  });

  it('rejects a date in the future', () => {
    expect(errorsOf(csv({ date: '2026-12-08' }))).toEqual(['date: 2026-12-08 is after today.']);
  });

  it('rejects a load that does not match the case', () => {
    expect(errorsOf(csv({ load: 'running-order' }))).toEqual([
      'load: stat-mm-40 is a max-mass case, got running-order.',
    ]);
  });

  it('requires a target speed for a moving-target case', () => {
    expect(errorsOf(csv({ case: 'mov-mm-30', subject_kph: '30.5' }))).toEqual([
      'target_kph: required for a moving-target case.',
    ]);
    const r = parseRunRow(csv({ case: 'mov-mm-30', subject_kph: '30.5', target_kph: '19.4' }), ctx);
    expect(r.ok && r.run.setup.targetSpeed).toBe(19.4);
  });
});

describe('example failed row', () => {
  it('parses and fails only the impact-speed check of stationary 40 km/h at maximum mass', () => {
    const r = parseRunRow(exampleFailedRow({ buildId: 'U-102-b1003', date: '2026-12-07', vehicleVariant: VARIANT, testPlanRevision: 'TP-AEB-03' }), ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const mm40 = MODELED_CASES.find((c) => c.id === 'stat-mm-40')!;
    const failed = checkResults(r.run, mm40).filter((c) => !c.passed).map((c) => c.check);
    expect(failed).toEqual(['impact-speed']);
  });
});
