// The values a reviewer can try, and the checks on what the page sends.

import type { Build } from '../engine/types';
import type { CatalogParameter, Tryable } from '../approvals/catalog';

const UPDATE_ID = /^U-\d{3,5}$/;
export const isUpdateId = (v: unknown): v is string => typeof v === 'string' && UPDATE_ID.test(v);

export type EditsResult = { ok: true; edits: Record<string, number> } | { ok: false; error: string };

/** Numbers for the approval's own braking values, inside their bounds. */
export function parseEdits(raw: unknown, parameters: readonly CatalogParameter[]): EditsResult {
  const edits: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    const def = parameters.find((p) => p.key === key);
    const bounds = def?.tryable;
    if (!bounds) return { ok: false, error: `${key} cannot be edited.` };
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
    if (!Number.isFinite(n) || n < bounds.lo || n > bounds.hi) {
      return { ok: false, error: `${def.label} must be a number between ${bounds.lo} and ${bounds.hi} ${def.unit}.` };
    }
    edits[key] = n;
  }
  return { ok: true, edits };
}

export interface EditableParameter extends Tryable {
  key: string;
  label: string;
  unit: string;
  proposed: number;
}

/** Every AEB number a reviewer can try on an update, the ones it changes first. */
export function editableParameters(parameters: readonly CatalogParameter[], from: Build, to: Build): EditableParameter[] {
  return parameters.flatMap((p) => {
    const bounds = p.tryable;
    const proposed = to.parameters[p.key];
    return bounds && typeof proposed === 'number' ? [{ key: p.key, label: p.label, unit: p.unit, ...bounds, proposed }] : [];
  }).sort((a, b) => Number(to.parameters[b.key] !== from.parameters[b.key]) - Number(to.parameters[a.key] !== from.parameters[a.key]));
}
