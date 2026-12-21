import { SAMPLE_CATALOG } from '../sample/aeb-sample';
import type { Assumption, Build, VersionStatement } from '../engine/types';
import type { AssumptionEntry, RevisionBase, Store, StoredRevision } from '../store/types';
import { approvedSoftware, startingFrom } from './approved';
import type { Catalog, StoredEvidence } from './catalog';
import { SAMPLE_APPROVAL_ID } from './subjects';

/** The catalog of an approval as it was set up, or null when there is none. */
export async function originalCatalog(store: Store, approvalId: string): Promise<Catalog | null> {
  if (approvalId === SAMPLE_APPROVAL_ID) return SAMPLE_CATALOG;
  return (await store.getApproval(approvalId))?.catalog ?? null;
}

/** The catalog as it is now: new updates start from the newest approved software. */
export async function loadCatalog(store: Store, approvalId: string): Promise<Catalog | null> {
  const catalog = await originalCatalog(store, approvalId);
  if (!catalog) return null;
  const now = (await approvedSoftware(store, catalog)).at(-1)!;
  return startingFrom(catalog, now.build, now.rxswin);
}

/** The catalog a saved revision was made on. `builds` are the stored ones of the approval. */
export function catalogOf(catalog: Catalog, revision: StoredRevision, builds: readonly Build[]): Catalog {
  const from = builds.find((b) => b.id === revision.fromBuildId);
  // A revision's own build was stored with the RXSWIN of the software it starts from.
  const own = builds.find((b) => b.id === revision.buildId);
  return from && own ? startingFrom(catalog, from, own.rxswin) : catalog;
}

/** Assumptions and statements about versions, which are stored together. */
export const splitEntries = (entries: readonly AssumptionEntry[]) => ({
  assumptions: entries.filter((e): e is Assumption => !('kind' in e)),
  statements: entries.filter((e): e is VersionStatement => 'kind' in e),
});

/** What people added to an approval: revision builds, results, resolutions and assumptions. */
export async function loadStoredEvidence(store: Store, approvalId: string): Promise<StoredEvidence> {
  const [builds, runs, resolutions, entries, withdrawals] = await Promise.all([
    store.listBuilds(approvalId),
    store.listRuns(approvalId),
    store.listResolutions(approvalId),
    store.listAssumptions(approvalId),
    store.listWithdrawals(approvalId),
  ]);
  return { builds, runs, resolutions, ...splitEntries(entries), withdrawals };
}

export const revisionBase = ({ approval }: Catalog): RevisionBase => ({
  approvalId: approval.id,
  lineage: approval.baselineLineage,
  rxswin: approval.rxswin,
});
