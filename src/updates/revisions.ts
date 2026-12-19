// Saving an edit creates the next revision. The unique (update, revision) key is
// the compare-and-set: a save based on an older revision, or one that loses a
// race, is rejected instead of overwriting.

import { loadCatalog, revisionBase } from '../approvals/load';
import type { ParamValue } from '../engine/types';
import type { Store } from '../store/types';

export interface SaveDeps {
  store: Store;
  nowMs: () => number;
  actor: string;
}

export interface SaveRequest {
  updateId: string;
  baseRevision: number;
  edits: Record<string, ParamValue>;
}

export type SaveOutcome = { ok: true; revision: number } | { ok: false; error: string; stale?: boolean };

const staleError = (updateId: string, current: number): SaveOutcome => ({
  ok: false,
  stale: true,
  error: `${updateId} is now at revision ${current}. Reload to see it, then edit again.`,
});

export async function saveRevision(deps: SaveDeps, request: SaveRequest): Promise<SaveOutcome> {
  const { store } = deps;
  const update = await store.getUpdate(request.updateId);
  if (!update) return { ok: false, error: `${request.updateId} is not loaded. Load the sample first.` };
  if (update.currentRevision !== request.baseRevision) return staleError(update.id, update.currentRevision);

  const base = await store.getRevision(update.id, request.baseRevision);
  if (!base) return { ok: false, error: `Revision ${request.baseRevision} of ${update.id} is missing.` };
  const parameters = { ...base.parameters, ...request.edits };
  if (Object.entries(request.edits).every(([k, v]) => base.parameters[k] === v)) {
    return { ok: false, error: `No change to save: revision ${base.revision} already has these values.` };
  }

  const catalog = await loadCatalog(store, update.approvalId);
  if (!catalog) return { ok: false, error: `The approval behind ${update.id} is missing.` };

  const next = base.revision + 1;
  const seq = 1000 + (await store.nextSeq('build'));
  const inserted = await store.insertRevision(
    {
      updateId: update.id,
      revision: next,
      buildId: `${update.id}-b${seq}`,
      buildSeq: seq,
      parameters,
      components: base.components,
      createdBy: deps.actor,
      createdMs: deps.nowMs(),
    },
    revisionBase(catalog),
  );
  if (!inserted) {
    const now = await store.getUpdate(update.id);
    return staleError(update.id, now?.currentRevision ?? next);
  }
  await store.audit(
    { actor: deps.actor, action: 'revision-saved', subject: update.id, updateId: update.id, detail: { revision: next, edits: request.edits } },
    deps.nowMs(),
  );
  return { ok: true, revision: next };
}
