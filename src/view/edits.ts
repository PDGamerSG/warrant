// The values a reviewer can try, and the checks on what the page sends.

import type { Build } from '../engine/types';
import { SAMPLE_PARAMETERS } from '../sample/aeb-sample';

interface Tryable {
  lo: number;
  hi: number;
  /** Slider step. */
  step: number;
  meaning: string;
}

const TRYABLE: Record<string, Tryable> = {
  'aeb.ttc_brake_s': { lo: 0.6, hi: 1.8, step: 0.05, meaning: 'seconds before impact at which emergency braking starts' },
  'aeb.warn_lead_s': { lo: 1, hi: 3, step: 0.1, meaning: 'seconds before impact at which the driver is warned' },
  'aeb.max_speed_kph': { lo: 40, hi: 130, step: 5, meaning: 'speed up to which emergency braking is active' },
};

const UPDATE_ID = /^U-\d{3,5}$/;
export const isUpdateId = (v: unknown): v is string => typeof v === 'string' && UPDATE_ID.test(v);

export type EditsResult = { ok: true; edits: Record<string, number> } | { ok: false; error: string };

/** Numbers for known parameters, inside their bounds. */
export function parseEdits(raw: unknown): EditsResult {
  const edits: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    const bounds = TRYABLE[key];
    const def = SAMPLE_PARAMETERS.find((p) => p.key === key);
    if (!bounds || !def) return { ok: false, error: `${key} cannot be edited.` };
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
    if (!Number.isFinite(n) || n < bounds.lo || n > bounds.hi) {
      return { ok: false, error: `${def.label} must be a number between ${bounds.lo} and ${bounds.hi} ${def.unit}.` };
    }
    edits[key] = n;
  }
  return { ok: true, edits };
}

export type PreviewRequest = { ok: true; updateId: string; edits: Record<string, number> } | { ok: false; error: string };

export function parsePreviewRequest(payload: unknown): PreviewRequest {
  const body = (payload ?? {}) as { updateId?: unknown; edits?: unknown };
  if (!isUpdateId(body.updateId)) return { ok: false, error: 'Unknown update. Reload the page.' };
  const parsed = parseEdits(body.edits);
  return parsed.ok ? { ok: true, updateId: body.updateId, edits: parsed.edits } : parsed;
}

export interface EditableParameter extends Tryable {
  key: string;
  label: string;
  unit: string;
  proposed: number;
}

/** Every AEB number a reviewer can try on an update, the ones it changes first. */
export function editableParameters(from: Build, to: Build): EditableParameter[] {
  return SAMPLE_PARAMETERS.flatMap((p) => {
    const bounds = TRYABLE[p.key];
    const proposed = to.parameters[p.key];
    return bounds && typeof proposed === 'number' ? [{ key: p.key, label: p.label, unit: p.unit, ...bounds, proposed }] : [];
  }).sort((a, b) => Number(to.parameters[b.key] !== from.parameters[b.key]) - Number(to.parameters[a.key] !== from.parameters[a.key]));
}
