import { SAMPLE_CATALOG } from '../sample/aeb-sample';
import type { RevisionBase, Store } from '../store/types';
import type { Catalog, StoredEvidence } from './catalog';
import { SAMPLE_APPROVAL_ID } from './subjects';

/** The catalog of an approval, or null when it is not set up. */
export async function loadCatalog(store: Store, approvalId: string): Promise<Catalog | null> {
  if (approvalId === SAMPLE_APPROVAL_ID) return SAMPLE_CATALOG;
  return (await store.getApproval(approvalId))?.catalog ?? null;
}

/** What people added to an approval: revision builds, results, resolutions and assumptions. */
export async function loadStoredEvidence(store: Store, approvalId: string): Promise<StoredEvidence> {
  const [builds, runs, resolutions, assumptions, withdrawals] = await Promise.all([
    store.listBuilds(approvalId),
    store.listRuns(approvalId),
    store.listResolutions(approvalId),
    store.listAssumptions(approvalId),
    store.listWithdrawals(approvalId),
  ]);
  return { builds, runs, resolutions, assumptions, withdrawals };
}

export const revisionBase = ({ approval, baseline }: Catalog): RevisionBase => ({
  approvalId: approval.id,
  baselineBuildId: baseline.id,
  lineage: approval.baselineLineage,
  rxswin: approval.rxswin,
});
