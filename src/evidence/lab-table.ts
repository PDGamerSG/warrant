// A lab exports results in its own columns. This matches them to Warrant's by name, converts
// units and words, and writes the same table Warrant's own sheet would hold. It decides
// nothing: the rows go through the same check as any others, and what it cannot read stays as
// it was, so that the check refuses it.

import { casesNear } from '../engine/case-words';
import { caseLabel } from '../engine/regulation';
import type { TestCase } from '../engine/types';
import { OPTIONAL_RUN_COLUMNS, RUN_COLUMNS, type RunColumn } from './run-row';
import { csvLine, splitTable } from './table';

/** Where a column of Warrant comes from: a column of the lab's table, or one value for every row. */
export type Origin = { column: number } | { value: string };
export type Match = Partial<Record<RunColumn, Origin>>;

export interface Converted {
  text: string;
  /** Columns without an origin. */
  missing: RunColumn[];
  notes: string[];
}

/** Names labs use, tested in this order on the header in lower case without signs and units. */
const NAMES: Array<[RunColumn, RegExp]> = [
  ['target_kph', /\b(target|gvt|evt|ept|ebt|lead|pedestrian|bicycle|cyclist) (vehicle )?(speed|velocity)\b|^v (target|gvt|evt|ept|ebt)$/],
  ['impact_kph', /\b(impact|collision|residual) (speed|velocity)\b|^v (imp|impact|coll|collision)\b|^impact$/],
  ['subject_kph', /\b(vut|subject|ego|host|vehicle|test|initial) (vehicle )?(speed|velocity)\b|^v (vut|ego|subject|test|0)$|^(speed|velocity|geschwindigkeit)$/],
  ['brake_ttc_s', /\b(ttc|time to collision)\b.*\b(brake|braking|aeb)\b|\b(brake|braking|aeb)\b.*\b(ttc|time to collision)\b/],
  ['warning_ttc_s', /\b(ttc|time to collision)\b.*\b(warning|fcw)\b|\b(warning|fcw)\b.*\b(ttc|time to collision)\b/],
  ['ttc_start_s', /\b(ttc|time to collision)\b/],
  ['warning_timing', /\b(warning|fcw)\b.*\b(timing|time|lead|in time)\b/],
  ['warning_modes', /\b(warning|fcw)\b.*\b(modes?|types?|signals?)\b/],
  ['braking_demand', /\b(braking|brake|deceleration)\b.*\b(demand|request|reached|ok)\b/],
  ['activation', /\b(activation|activated|active|aeb)\b/],
  ['lateral_offset_m', /\b(lateral|offset|overlap)\b/],
  ['approach_s', /\b(approach|run up|runup|steady)\b/],
  ['slope_pct', /\b(slope|gradient|grade)\b/],
  ['ambient_c', /\b(ambient|temperature|temp)\b/],
  ['light_lux', /\b(light|lux|illuminance|illumination|brightness)\b/],
  ['fuel_pct', /\b(fuel|tank|charge|soc)\b/],
  ['surface', /\b(surface|road|track condition)\b/],
  ['load', /\b(load|loading|loaded|laden|mass|weight)\b/],
  ['test_plan', /\b(test plan|plan|procedure|protocol)\b/],
  ['date', /\b(date|datum|day)\b/],
  ['source', /\b(source|report|run (no|number|id)|record|file|run)\b/],
  ['build', /\b(build|software|sw|release)\b/],
  ['variant', /\b(variant|vehicle|car|vin)\b/],
  ['case', /\b(case|test|scenario|testfall)\b/],
];

const plain = (header: string) => header.replace(/[[(].*?[\])]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const unitOf = (header: string) => (/[[(]\s*([^\])]+?)\s*[\])]/.exec(header)?.[1] ?? '').toLowerCase().replace(/\s/g, '');

/** Factors into the unit Warrant uses. */
const UNITS: Partial<Record<RunColumn, { to: string; from: Record<string, number> }>> = {
  subject_kph: { to: 'km/h', from: { 'm/s': 3.6, mps: 3.6, mph: 1.609344 } },
  target_kph: { to: 'km/h', from: { 'm/s': 3.6, mps: 3.6, mph: 1.609344 } },
  impact_kph: { to: 'km/h', from: { 'm/s': 3.6, mps: 3.6, mph: 1.609344 } },
  lateral_offset_m: { to: 'm', from: { cm: 0.01, mm: 0.001 } },
  approach_s: { to: 's', from: { ms: 0.001 } },
  ttc_start_s: { to: 's', from: { ms: 0.001 } },
  brake_ttc_s: { to: 's', from: { ms: 0.001 } },
  warning_ttc_s: { to: 's', from: { ms: 0.001 } },
  light_lux: { to: 'lux', from: { klx: 1000, klux: 1000 } },
};

const PASSED = /^(pass(ed)?|ok|yes|y|true|1|i\.?\s?o\.?)$/i;
const FAILED = /^(fail(ed)?|nok|not ok|no|n|false|0|n\.?\s?i\.?\s?o\.?)$/i;
const LADEN = /^(max[- ]?mass|maximum mass|laden|fully laden|fully loaded|loaded|gvm|gvw|gvwr|max)$/i;
const EMPTY = /^(running[- ]order|mass in running order|unladen|empty|driver only|kerb|curb|mro)$/i;
const CHECKS: RunColumn[] = ['warning_timing', 'warning_modes', 'braking_demand', 'activation'];

/** The header and the rows of a table that does not use Warrant's columns. Null for one that does, or that has no header. */
export function labHeader(text: string): { header: string[]; rows: string[][] } | null {
  const table = splitTable(text);
  if (!table) return null;
  const [header, ...rows] = table;
  const own = new Set<string>(RUN_COLUMNS);
  const lower = header!.map((h) => h.toLowerCase());
  if (rows.length === 0 || (lower.every((h) => own.has(h)) && RUN_COLUMNS.every((c) => OPTIONAL_RUN_COLUMNS.includes(c) || lower.includes(c)))) return null;
  // A first row of values has numbers in it; a header has names only.
  if (header!.filter((h) => /^-?\d+([.,]\d+)?$/.test(h)).length > 0) return null;
  return { header: header!, rows };
}

/** The likeliest origin of each column. `known` holds what is the same for every row unless the table says otherwise. */
export function suggestMatch(header: string[], known: Partial<Record<RunColumn, string>> = {}): Match {
  const names = header.map(plain);
  const taken = new Set<number>();
  const match: Match = {};
  const take = (column: RunColumn, i: number) => {
    if (i < 0 || match[column]) return;
    match[column] = { column: i };
    taken.add(i);
  };
  // Warrant's own names win over any guess.
  for (const c of RUN_COLUMNS) take(c, header.findIndex((h) => h.trim().toLowerCase() === c));
  for (const [c, re] of NAMES) take(c, names.findIndex((n, i) => !taken.has(i) && re.test(n)));
  for (const [c, value] of Object.entries(known) as Array<[RunColumn, string]>) if (!match[c] && value) match[c] = { value };
  return match;
}

const number = (raw: string) => (/^-?\d+(?:[.,]\d+)?$/.test(raw) ? Number(raw.replace(',', '.')) : NaN);
const short = (n: number) => String(Number(n.toFixed(6)));

/** One cell in Warrant's unit and words. An unknown word stays as it is. */
function cell(column: RunColumn, raw: string, header: string): string {
  const value = raw.trim();
  if (value === '') return '';
  if (CHECKS.includes(column)) return PASSED.test(value) ? 'pass' : FAILED.test(value) ? 'fail' : value;
  if (column === 'load') return LADEN.test(value) ? 'max-mass' : EMPTY.test(value) ? 'running-order' : value;
  if (column === 'surface') return value.toLowerCase();
  if (column === 'source') return value.replace(/\s+/g, '-');
  if (column === 'date') {
    const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(value);
    return german ? `${german[3]}-${german[2]!.padStart(2, '0')}-${german[1]!.padStart(2, '0')}` : (/^\d{4}-\d{2}-\d{2}/.exec(value)?.[0] ?? value);
  }
  const n = number(value);
  if (!Number.isFinite(n)) return value;
  const converted = n * (UNITS[column]?.from[unitOf(header)] ?? 1);
  // One decimal is kept. Rounded down, a run just above its limit would pass.
  return column === 'impact_kph' ? short(Math.ceil(Number((converted * 10).toFixed(6))) / 10) : short(converted);
}

export function convertTable(text: string, match: Match, cases: readonly TestCase[]): Converted {
  const table = labHeader(text);
  if (!table) return { text, missing: [], notes: [] };
  const { header, rows } = table;
  const origins = RUN_COLUMNS.map((c) => [c, match[c]] as const);

  const converted = rows.map((row) => {
    const values = Object.fromEntries(
      origins.map(([c, o]) => [c, !o ? '' : 'value' in o ? o.value : cell(c, row[o.column] ?? '', header[o.column]!)]),
    ) as Record<RunColumn, string>;
    const found = casesNear(values.case, { load: values.load, subjectSpeed: Number(values.subject_kph) || null }, cases);
    return { ...values, case: found.length === 1 ? found[0]!.id : values.case };
  });

  const used = new Set(origins.flatMap(([, o]) => (o && 'column' in o ? [o.column] : [])));
  const unused = header.filter((_, i) => !used.has(i));
  const units = new Map<string, string[]>();
  for (const [c, o] of origins) {
    if (!o || !('column' in o)) continue;
    const unit = UNITS[c];
    if (unit?.from[unitOf(header[o.column]!)]) units.set(unit.to, [...(units.get(unit.to) ?? []), header[o.column]!]);
  }
  const uneven = rows.flatMap((r, i) => (r.length === header.length ? [] : [`Row ${i + 1} has ${r.length} cells, the header has ${header.length}. Check that its values are in the right columns.`]));
  const named = converted.filter((r, i) => match.case && 'column' in match.case && r.case !== (rows[i]![match.case.column] ?? '').trim());
  const label = new Map(cases.map((c) => [c.id, caseLabel(c)]));
  return {
    text: [RUN_COLUMNS.join(','), ...converted.map((r) => csvLine(RUN_COLUMNS.map((c) => r[c])))].join('\n'),
    missing: origins.filter(([c, o]) => !o && c !== 'target_kph' && !OPTIONAL_RUN_COLUMNS.includes(c)).map(([c]) => c),
    notes: [
      ...uneven.slice(0, 5),
      ...(named.length > 0 ? [`Tests read from words: ${[...new Set(named.map((r) => label.get(r.case)!))].join('; ')}.`] : []),
      ...(units.size > 0 ? [`Converted: ${[...units].map(([to, names]) => `${names.join(' and ')} to ${to}`).join(', ')}.`] : []),
      ...(unused.length > 0 ? [`Not used: ${unused.join(', ')}.`] : []),
    ],
  };
}

/** One passing run in a lab's own columns, for the sample: the second run the driver-only test at 60 km/h waits for. */
export function exampleLabTable(opts: { buildId: string; date: string }): string {
  const [year, month, day] = opts.date.split('-');
  const row = {
    'Run No': `SAMPLE-TRACK-${/\d+$/.exec(opts.buildId)?.[0] ?? '0101'}`,
    Test: 'Stationary car, 60 km/h, unladen',
    Software: opts.buildId,
    Date: `${day}.${month}.${year}`,
    'VUT speed [m/s]': '16.45',
    Loading: 'unladen',
    'Lateral offset [cm]': '4',
    'Straight approach [s]': '3.4',
    'TTC at start [s]': '4.7',
    'Road surface': 'dry',
    'Slope [%]': '0.2',
    'Air temperature [°C]': '15',
    'Illuminance [klx]': '21',
    'Fuel [%]': '82',
    'Impact speed [m/s]': '2.1',
    'Warning timing': 'OK',
    'Warning modes': 'OK',
    'Braking demand': 'OK',
    Activation: 'OK',
    'TTC at brake onset [s]': '1.09',
    'TTC at warning [s]': '1.98',
    Operator: 'Track team (sample)',
  };
  return `${csvLine(Object.keys(row))}\n${csvLine(Object.values(row))}`;
}
