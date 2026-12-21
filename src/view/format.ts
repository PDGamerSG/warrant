import type { ValueRange } from '../engine/evidence-map';
import type { ParamValue } from '../engine/types';

export function withUnit(value: ParamValue | undefined | null, unit: string | undefined): string {
  if (value === undefined || value === null) return '—';
  return unit ? `${value} ${unit}` : String(value);
}

/** A value range in words, exact about which ends belong to it. */
export function rangeText(r: ValueRange, unit: string): string {
  const from = withUnit(r.from, unit);
  const to = withUnit(r.to, unit);
  if (r.from === r.to) return `exactly ${from}`;
  if (r.includesFrom) return r.includesTo ? `from ${from} to ${to}` : `from ${from} up to but not including ${to}`;
  return r.includesTo ? `above ${from} up to ${to}` : `above ${from} and below ${to}`;
}

/** Names in a sentence: "U-101, U-102 and U-103". */
export const listed = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
