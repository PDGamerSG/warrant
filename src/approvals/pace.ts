// How fast a team drives. It belongs to the approval, because the same track, targets and
// car are behind all of its runs. It changes no decision, only how the work is described.

import type { Pace } from '../engine/track';
import type { Store } from '../store/types';
import { approvalEditor, type AccessDeps, type Reviewer } from '../updates/access';
import { SAMPLE_APPROVAL_ID } from './subjects';

/** Belongs to the fictional sample, like its runs. */
export const SAMPLE_PACE: Pace = { runsPerDay: 6, daysAfter: 5 };

export interface KnownPace extends Pace {
  /** True for the figures that come with the sample. */
  example: boolean;
}

export async function paceOf(store: Store, approvalId: string): Promise<KnownPace | null> {
  const own = await store.getPace(approvalId);
  if (own) return { ...own, example: false };
  return approvalId === SAMPLE_APPROVAL_ID ? { ...SAMPLE_PACE, example: true } : null;
}

/** A whole number as a field or a tool gives it. Null when it is none, or outside the limits. */
function whole(value: unknown, lo: number, hi: number): number | null {
  const text = typeof value === 'number' || typeof value === 'string' ? String(value).trim() : '';
  const n = text === '' ? NaN : Number(text);
  return Number.isInteger(n) && n >= lo && n <= hi ? n : null;
}

export async function setPace(
  deps: AccessDeps & { actor: string; nowMs: () => number },
  approvalId: string,
  asked: { runsPerDay?: unknown; daysAfter?: unknown },
): Promise<Reviewer> {
  const runsPerDay = whole(asked.runsPerDay, 1, 500);
  if (runsPerDay === null) return { ok: false, error: 'Runs in a day: give a whole number from 1 to 500.' };
  const daysAfter = whole(asked.daysAfter, 0, 250);
  if (daysAfter === null) return { ok: false, error: 'Working days after the last run: give a whole number from 0 to 250.' };
  const editor = await approvalEditor(deps, approvalId);
  if (!editor.ok) return editor;
  await deps.store.savePace(approvalId, { runsPerDay, daysAfter }, deps.nowMs());
  await deps.store.audit({ actor: deps.actor, action: 'pace-set', subject: approvalId, updateId: approvalId, detail: { runsPerDay, daysAfter } }, deps.nowMs());
  return { ok: true };
}
