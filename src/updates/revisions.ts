// Saving an edit creates the next revision. The unique (update, revision) key is
// the compare-and-set: a save based on an older revision, or one that loses a
// race, is rejected instead of overwriting.

import type { Catalog } from '../approvals/catalog';
import { catalogOf, loadCatalog, originalCatalog, revisionBase } from '../approvals/load';
import type { ParamValue } from '../engine/types';
import type { Store, StoredRevision, StoredUpdate } from '../store/types';
import { changeOf } from './change-of';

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

/** The revision a save is based on, with the catalog it was made on and the one new updates start from. */
async function openBase(store: Store, updateId: string, baseRevision: number) {
  const update = await store.getUpdate(updateId);
  if (!update) return { failure: { ok: false, error: `${updateId} is not loaded. Load the sample first.` } as SaveOutcome };
  if (update.currentRevision !== baseRevision) return { failure: staleError(update.id, update.currentRevision) };
  const base = await store.getRevision(update.id, baseRevision);
  if (!base) return { failure: { ok: false, error: `Revision ${baseRevision} of ${update.id} is missing.` } as SaveOutcome };
  const original = await originalCatalog(store, update.approvalId);
  if (!original) return { failure: { ok: false, error: `The approval behind ${update.id} is missing.` } as SaveOutcome };
  return { update, base, original };
}

async function insertNext(deps: SaveDeps, update: StoredUpdate, base: StoredRevision, catalog: Catalog, build: Pick<StoredRevision, 'parameters' | 'components'>, detail: object): Promise<SaveOutcome> {
  const { store } = deps;
  const next = base.revision + 1;
  const seq = 1000 + (await store.nextSeq('build'));
  const inserted = await store.insertRevision(
    {
      updateId: update.id,
      revision: next,
      fromBuildId: catalog.baseline.id,
      buildId: `${update.id}-b${seq}`,
      buildSeq: seq,
      parameters: build.parameters,
      components: build.components,
      createdBy: deps.actor,
      createdMs: deps.nowMs(),
    },
    revisionBase(catalog),
  );
  if (!inserted) {
    const now = await store.getUpdate(update.id);
    return staleError(update.id, now?.currentRevision ?? next);
  }
  await store.audit({ actor: deps.actor, action: 'revision-saved', subject: update.id, updateId: update.id, detail: { revision: next, ...detail } }, deps.nowMs());
  return { ok: true, revision: next };
}

export async function saveRevision(deps: SaveDeps, request: SaveRequest): Promise<SaveOutcome> {
  const opened = await openBase(deps.store, request.updateId, request.baseRevision);
  if ('failure' in opened) return opened.failure!;
  const { update, base, original } = opened;
  if (Object.entries(request.edits).every(([k, v]) => base.parameters[k] === v)) {
    return { ok: false, error: `No change to save: revision ${base.revision} already has these values.` };
  }
  const catalog = catalogOf(original, base, await deps.store.listBuilds(update.approvalId));
  const parameters = { ...base.parameters, ...request.edits };
  return insertNext(deps, update, base, catalog, { parameters, components: base.components }, { edits: request.edits });
}

/** Puts the update's own changes on top of the newest approved software, as its next revision. */
export async function rebaseUpdate(deps: SaveDeps, request: Pick<SaveRequest, 'updateId' | 'baseRevision'>): Promise<SaveOutcome> {
  const { store } = deps;
  const opened = await openBase(store, request.updateId, request.baseRevision);
  if ('failure' in opened) return opened.failure!;
  const { update, base, original } = opened;
  const newest = (await loadCatalog(store, update.approvalId))!;
  if (newest.baseline.id === base.fromBuildId) return { ok: false, error: `${update.id} already starts from the newest approved software.` };
  if (newest.baseline.id === base.buildId) return { ok: false, error: `${update.id} is the newest approved software.` };
  const old = catalogOf(original, base, await store.listBuilds(update.approvalId));
  const change = changeOf(old, base);
  const build = {
    parameters: { ...newest.baseline.parameters, ...change.parameters },
    components: { ...newest.baseline.components, ...change.components },
  };
  return insertNext(deps, update, base, newest, build, { onto: newest.approval.rxswin });
}
