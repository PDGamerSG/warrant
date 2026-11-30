// Evaluates the current stored revision of an update, with optional draft edits.

import { evaluateUpdate, type EvaluateInput } from '../engine/evaluate';
import type { ParamValue, UpdateResult } from '../engine/types';
import { revisionInput, type StoredEvidence } from '../sample/aeb-sample';
import type { Store, StoredRevision, StoredUpdate } from '../store/types';

export interface Review {
  update: StoredUpdate;
  revision: StoredRevision;
  input: EvaluateInput;
  result: UpdateResult;
}

export async function loadReview(
  store: Store,
  updateId: string,
  draftEdits: Record<string, ParamValue> = {},
): Promise<Review | null> {
  const update = await store.getUpdate(updateId);
  if (!update) return null;
  const revision = await store.getRevision(updateId, update.currentRevision);
  if (!revision) return null;
  const input = revisionInput(updateId, revision, draftEdits, await storedEvidence(store));
  return { update, revision, input, result: evaluateUpdate(input) };
}

/** Revision builds, imported runs and resolutions from storage. */
export async function storedEvidence(store: Store): Promise<StoredEvidence> {
  const [builds, runs, resolutions] = await Promise.all([store.listBuilds(), store.listRuns(), store.listResolutions()]);
  return { builds, runs, resolutions };
}
