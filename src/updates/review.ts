// Evaluates the current stored revision of an update, with optional draft edits.

import { assumptionsVersion, catalogInput, today, type Catalog, type StoredEvidence } from '../approvals/catalog';
import { catalogOf, loadStoredEvidence, originalCatalog } from '../approvals/load';
import { evaluateUpdate, type EvaluateInput } from '../engine/evaluate';
import { REGULATIONS, sourceOf } from '../engine/regulation';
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

/** The same for several updates. What belongs to an approval is read once for all of its updates. */
export async function loadReviews(store: Store, updates: StoredUpdate[], asOf: string = today()): Promise<Review[]> {
  const approvals = [...new Set(updates.map((u) => u.approvalId))];
  const read = new Map(
    await Promise.all(approvals.map(async (id) => [id, await Promise.all([originalCatalog(store, id), loadStoredEvidence(store, id)])] as const)),
  );
  const revisions = new Map((await store.listCurrentRevisions(updates.map((u) => u.id))).map((r) => [r.updateId, r]));
  return updates.flatMap((update): Review[] => {
    const [catalog, stored] = read.get(update.approvalId)!;
    const revision = revisions.get(update.id);
    return catalog && revision ? [reviewOf({ update, revision, catalog: catalogOf(catalog, revision, stored.builds), stored }, {}, asOf)] : [];
  });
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
    profile: sourceOf(REGULATIONS[catalog.approval.regulation]),
  };
  return { ...read, input, result: evaluateUpdate(input), vector };
}
