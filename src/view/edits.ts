// Validates what-if requests from the UI before they reach the engine.

import { SAMPLE_UPDATES } from '../sample/aeb-sample';

const NUMERIC_BOUNDS: Record<string, { lo: number; hi: number; step: number; unit: string }> = {
  'aeb.ttc_brake_s': { lo: 0.6, hi: 1.8, step: 0.05, unit: 's' },
  'aeb.warn_lead_s': { lo: 0.5, hi: 5, step: 0.1, unit: 's' },
  'aeb.max_speed_kph': { lo: 10, hi: 200, step: 1, unit: 'km/h' },
};

export type PreviewRequest =
  | { ok: true; updateId: string; edits: Record<string, number> }
  | { ok: false; error: string };

export function parsePreviewRequest(payload: unknown): PreviewRequest {
  const body = (payload ?? {}) as { updateId?: unknown; edits?: unknown };
  const updateId = typeof body.updateId === 'string' ? body.updateId : '';
  const update = SAMPLE_UPDATES.find((u) => u.id === updateId);
  if (!update) return { ok: false, error: `Unknown update ${updateId || '(none)'}.` };

  const edits: Record<string, number> = {};
  const raw = body.edits && typeof body.edits === 'object' ? (body.edits as Record<string, unknown>) : {};
  for (const [key, value] of Object.entries(raw)) {
    if (!(key in update.change.parameters)) return { ok: false, error: `${key} cannot be edited on ${update.id}.` };
    const bounds = NUMERIC_BOUNDS[key];
    if (!bounds) return { ok: false, error: `${key} cannot be edited on ${update.id}.` };
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
    if (!Number.isFinite(n) || n < bounds.lo || n > bounds.hi) {
      return { ok: false, error: `${key} must be a number between ${bounds.lo} and ${bounds.hi} ${bounds.unit}.` };
    }
    edits[key] = n;
  }
  return { ok: true, updateId: update.id, edits };
}

export interface EditableParameter {
  key: string;
  unit: string;
  lo: number;
  hi: number;
  /** Slider step. */
  step: number;
  proposed: number;
}

/** Parameters the what-if editor offers for an update: the numeric ones it changes. */
export function editableParameters(updateId: string): EditableParameter[] {
  const update = SAMPLE_UPDATES.find((u) => u.id === updateId);
  if (!update) return [];
  return Object.entries(update.change.parameters).flatMap(([key, value]) => {
    const bounds = NUMERIC_BOUNDS[key];
    return bounds && typeof value === 'number' ? [{ key, ...bounds, proposed: value }] : [];
  });
}
