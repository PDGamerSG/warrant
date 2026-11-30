// Validates save and confirm requests from the UI before they reach storage or Jira.

import { MODELED_CASES } from '../engine/regulation';
import { SAMPLE_UPDATES } from '../sample/aeb-sample';
import { parsePreviewRequest } from './edits';

const isPositiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

export type SaveRequestResult =
  | { ok: true; updateId: string; baseRevision: number; edits: Record<string, number> }
  | { ok: false; error: string };

export function parseSaveRequest(payload: unknown): SaveRequestResult {
  const preview = parsePreviewRequest(payload);
  if (!preview.ok) return preview;
  const { baseRevision } = (payload ?? {}) as { baseRevision?: unknown };
  if (!isPositiveInt(baseRevision)) return { ok: false, error: 'The revision being edited is missing. Reload the page.' };
  if (Object.keys(preview.edits).length === 0) return { ok: false, error: 'Change a value before saving a revision.' };
  return { ok: true, updateId: preview.updateId, baseRevision, edits: preview.edits };
}

export type ConfirmRequestResult =
  | { ok: true; updateId: string; revision: number; caseIds: string[] }
  | { ok: false; error: string };

export function parseConfirmRequest(payload: unknown): ConfirmRequestResult {
  const body = (payload ?? {}) as { updateId?: unknown; revision?: unknown; caseIds?: unknown };
  const update = SAMPLE_UPDATES.find((u) => u.id === body.updateId);
  if (!update) return { ok: false, error: `Unknown update ${typeof body.updateId === 'string' ? body.updateId : '(none)'}.` };
  if (!isPositiveInt(body.revision)) return { ok: false, error: 'The revision being confirmed is missing. Reload the page.' };
  const raw = Array.isArray(body.caseIds) ? body.caseIds : [];
  const known = new Set(MODELED_CASES.map((c) => c.id));
  const caseIds: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string' || !known.has(id)) return { ok: false, error: `Unknown case ${String(id)}.` };
    if (!caseIds.includes(id)) caseIds.push(id);
  }
  if (caseIds.length === 0) return { ok: false, error: 'Select at least one case.' };
  return { ok: true, updateId: update.id, revision: body.revision, caseIds };
}
