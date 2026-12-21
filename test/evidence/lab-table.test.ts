import { describe, expect, it } from 'vitest';
import { convertTable, exampleLabTable, labHeader, suggestMatch, type Match } from '../../src/evidence/lab-table';
import { importRuns } from '../../src/evidence/import';
import { SAMPLE_APPROVAL, SAMPLE_CATALOG } from '../../src/sample/aeb-sample';
import { loadSample } from '../../src/sample/loader';
import { loadReview } from '../../src/updates/review';
import { PLAN, fakeDeps } from '../fakes/deps';
import { RUN_COLUMNS, parseRunRows } from '../../src/evidence/run-row';
import { MODELED_CASES } from '../../src/engine/regulation';
import { build } from '../helpers';

const HEADER = 'Run No;Test;Software;Date;VUT speed [m/s];Target speed [km/h];Loading;Lateral offset [cm];Straight approach [s];TTC at start [s];Road surface;Slope [%];Air temperature [°C];Illuminance [klx];Fuel [%];Impact speed [m/s];Warning timing;Warning modes;Braking demand;Activation;Operator;Remark';
const ROW = 'P26-0417;Stationary car, 40 km/h, laden;U-102-b1003;03.12.2026 14:20;10,97;;GVM;4;3,2;4,6;Dry;0,3;16;23;80;3,312;OK;OK;yes;NOK;R. Lab;target 2';
const TEXT = `${HEADER}\n${ROW}`;
const ctx = { cases: MODELED_CASES, builds: [build('U-102-b1003', { 'aeb.ttc_brake_s': 0.9 })], today: '2026-12-07' };
const known = { variant: 'V1', test_plan: 'TP-3' };

const convert = (text: string, over: Partial<Match> = {}) => {
  const { header } = labHeader(text)!;
  return convertTable(text, { ...suggestMatch(header, known), ...over }, MODELED_CASES);
};

describe('a table with the lab’s own columns', () => {
  it('is told apart from Warrant’s own', () => {
    expect(labHeader(TEXT)!.header).toHaveLength(22);
    expect(labHeader(`${RUN_COLUMNS.join(',')}\n1,2`)).toBeNull();
    expect(labHeader('stat-mm-40\tU-102-b1003\tV1')).toBeNull();
    expect(labHeader('')).toBeNull();
  });

  it('gets its columns matched by their names, whatever the order', () => {
    const match = suggestMatch(labHeader(TEXT)!.header, known);
    const from = (c: keyof Match) => (match[c] && 'column' in match[c]! ? HEADER.split(';')[match[c]!.column] : match[c]);
    expect(from('source')).toBe('Run No');
    expect(from('case')).toBe('Test');
    expect(from('build')).toBe('Software');
    expect(from('subject_kph')).toBe('VUT speed [m/s]');
    expect(from('target_kph')).toBe('Target speed [km/h]');
    expect(from('impact_kph')).toBe('Impact speed [m/s]');
    expect(from('ttc_start_s')).toBe('TTC at start [s]');
    expect(from('ambient_c')).toBe('Air temperature [°C]');
    expect(from('warning_timing')).toBe('Warning timing');
    expect(from('variant')).toEqual({ value: 'V1' });
    expect(from('test_plan')).toEqual({ value: 'TP-3' });
  });

  it('becomes rows Warrant can check, with units, words and dates converted', () => {
    const r = convert(TEXT);
    expect(r.missing).toEqual([]);
    const parsed = parseRunRows(r.text, ctx);
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    expect(parsed.runs[0]).toMatchObject({
      caseId: 'stat-mm-40',
      buildId: 'U-102-b1003',
      vehicleVariant: 'V1',
      date: '2026-12-03',
      source: { ref: 'P26-0417' },
      impactSpeed: 12,
      setup: { subjectSpeed: 39.492, targetSpeed: null, load: 'max-mass', lateralOffsetM: 0.04, lightLux: 23000, surface: 'dry' },
      checks: [
        { check: 'warning-timing', passed: true },
        { check: 'warning-modes', passed: true },
        { check: 'braking-demand', passed: true },
        { check: 'activation', passed: false },
      ],
    });
    expect(r.notes).toContain('Not used: Operator, Remark.');
    expect(r.notes).toContain('Converted: VUT speed [m/s] and Impact speed [m/s] to km/h, Lateral offset [cm] to m, Illuminance [klx] to lux.');
  });

  it('never rounds an impact speed down, because that could pass a failed run', () => {
    const at = (value: string) => {
      const parsed = parseRunRows(convert(TEXT.replace('3,312', value)).text, ctx);
      return parsed.ok ? parsed.runs[0]!.impactSpeed : parsed.errors;
    };
    expect(at('3,334')).toBe(12.1);
    expect(at('0,01')).toBe(0.1);
    expect(at('0')).toBe(0);
  });

  it('names what is missing instead of making it up', () => {
    const short = TEXT.split('\n').map((l) => l.split(';').filter((_, i) => i !== 11 && i !== 5).join(';')).join('\n');
    // A target speed is only there for moving targets, so its absence is no fault.
    expect(convert(short).missing).toEqual(['slope_pct']);
    expect(convert(short, { slope_pct: { value: '0.5' } }).missing).toEqual([]);
  });

  it('leaves a word it does not know as it is, for the check to refuse', () => {
    const parsed = parseRunRows(convert(TEXT.replace(';NOK;', ';see note;').replace('GVM', 'half')).text, ctx);
    expect(parsed).toMatchObject({ ok: false, errors: expect.arrayContaining(['load: expected max-mass or running-order, got "half".', 'activation: expected pass or fail, got "see note".']) });
  });

  it('takes the test only where the words fit exactly one', () => {
    const parsed = parseRunRows(convert(TEXT.replace('Stationary car, 40 km/h, laden', 'Car, 60 km/h')).text, ctx);
    expect(parsed).toMatchObject({ ok: false, errors: expect.arrayContaining(['case: Car, 60 km/h is not a test of this approval.']) });
  });

  it('uses the loading and speed columns to complete a test that is only half named', () => {
    const parsed = parseRunRows(convert(TEXT.replace('Stationary car, 40 km/h, laden', 'Stationary car')).text, ctx);
    expect(parsed.ok && parsed.runs[0]!.caseId).toBe('stat-mm-40');
  });

  it('closes a test of the sample with the lab table that comes with it', async () => {
    const f = fakeDeps();
    await loadSample(f.deps, PLAN);
    const review = async () => (await loadReview(f.store, 'U-102'))!;
    const text = exampleLabTable({ buildId: (await review()).revision.buildId, date: '2026-12-01' });
    const match = suggestMatch(labHeader(text)!.header, { variant: SAMPLE_APPROVAL.vehicleVariant, test_plan: SAMPLE_APPROVAL.testPlanRevision });
    const converted = convertTable(text, match, SAMPLE_APPROVAL.cases);
    expect(converted.missing).toEqual([]);
    expect(await importRuns(f.deps, SAMPLE_CATALOG, converted.text)).toMatchObject({ ok: true, imported: [{ caseId: 'stat-ro-60', failedChecks: [] }] });
    expect((await review()).result.cases.find((c) => c.caseId === 'stat-ro-60')).toMatchObject({ state: 'carried-forward', runsNeeded: 0 });
  });
});
