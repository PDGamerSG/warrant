// Evaluates the current stored revision of an update, with optional draft edits.

import { assumptionsVersion, catalogInput, today, type Catalog, type StoredEvidence } from '../approvals/catalog';
import { catalogOf, loadStoredEvidence, originalCatalog } from '../approvals/load';
import { evaluateUpdate, type EvaluateInput } from '../engine/evaluate';
import { R152_SOURCE } from '../engine/regulation';
import type { ParamValue, UpdateResult } from '../engine/types';
import type { InputVector } from '../records/types';
import type { Store, StoredRevision, StoredUpdate } from '../store/types';

export interface Review {
  update: StoredUpdate;
  revision: StoredRevision;
  catalog: Catalog;
  stored: StoredEvidence;
  input: EvaluateInput;
  result: UpdateResult;
  /** The inputs this result was computed from. */
  vector: InputVector;
}

export async function loadReview(
  store: Store,
  updateId: string,
  draftEdits: Record<string, ParamValue> = {},
  asOf: string = today(),
): Promise<Review | null> {
  const update = await store.getUpdate(updateId);
  if (!update) return null;
  const [revision, catalog, stored] = await Promise.all([
    store.getRevision(updateId, update.currentRevision),
    originalCatalog(store, update.approvalId),
    loadStoredEvidence(store, update.approvalId),
  ]);
  if (!revision || !catalog) return null;
  return reviewOf({ update, revision, catalog: catalogOf(catalog, revision, stored.builds), stored }, draftEdits, asOf);
}

/** The review of inputs already read, for callers that look at many updates of one approval. */
export function reviewOf(
  read: Pick<Review, 'update' | 'revision' | 'catalog' | 'stored'>,
  draftEdits: Record<string, ParamValue> = {},
  asOf: string = today(),
): Review {
  const { update, revision, catalog, stored } = read;
  const input = catalogInput(catalog, update.id, revision, draftEdits, stored, asOf);
  const vector: InputVector = {
    updateId: update.id,
    revision: revision.revision,
    evidence: stored.runs.length + stored.resolutions.length,
    assumptions: assumptionsVersion(catalog, stored),
    profile: R152_SOURCE,
  };
  return { ...read, input, result: evaluateUpdate(input), vector };
}
