// Every update at a glance, for the overview and the dashboard gadget.

import { catalogOf, loadStoredEvidence, originalCatalog } from '../approvals/load';
import type { Catalog, StoredEvidence } from '../approvals/catalog';
import { runsNeeded } from '../engine/effort';
import type { RecordView } from '../records/record-labels';
import { toRecordViews } from '../records/record-view';
import { toUpdateView } from '../view/update-view';
import { visibleUpdates, type AccessDeps } from './access';
import { reviewOf } from './review';

export interface OverviewRow {
  updateId: string;
  issueKey: string;
  summary: string;
  approvalId: string;
  approvalName: string;
  revision: number;
  change: string;
  kept: number;
  total: number;
  runsNeeded: number;
  onHold: number;
  /** The latest assessment, or null when there is none. */
  assessment: { id: string; status: RecordView['status']; statusText: string } | null;
  /** True when no case is open and the latest assessment is current. */
  settled: boolean;
}

/** Enough for a page; the newest updates have the highest numbers. */
const MOST = 60;

export async function overview(deps: AccessDeps): Promise<OverviewRow[]> {
  const { store } = deps;
  const updates = (await visibleUpdates(deps, await store.listUpdates())).sort((a, b) => b.createdMs - a.createdMs).slice(0, MOST);
  const approvals = new Map<string, { catalog: Catalog; stored: StoredEvidence }>();
  await Promise.all(
    [...new Set(updates.map((u) => u.approvalId))].map(async (id) => {
      const [catalog, stored] = await Promise.all([originalCatalog(store, id), loadStoredEvidence(store, id)]);
      if (catalog) approvals.set(id, { catalog, stored });
    }),
  );
  const rows = await Promise.all(
    updates.map(async (update): Promise<OverviewRow | null> => {
      const approval = approvals.get(update.approvalId);
      const [revision, records] = await Promise.all([store.getRevision(update.id, update.currentRevision), store.listRecords(update.id)]);
      if (!approval || !revision) return null;
      const { catalog, stored } = approval;
      const review = reviewOf({ update, revision, stored, catalog: catalogOf(catalog, revision, stored.builds) });
      const view = toUpdateView(review.result, review.input);
      const total = view.rows.length;
      const kept = view.rows.filter((r) => r.state.startsWith('carried-forward')).length;
      const [latest] = toRecordViews(records, review);
      return {
        updateId: update.id,
        issueKey: update.issueKey,
        summary: update.summary,
        approvalId: update.approvalId,
        approvalName: approval.catalog.approval.name,
        revision: revision.revision,
        change: [...view.changes, ...view.componentChanges].map((c) => `${c.label} ${c.from} to ${c.to}`).join('; ') || 'No change',
        kept,
        total,
        runsNeeded: runsNeeded(review.result.cases),
        onHold: review.result.counts['on-hold'],
        assessment: latest ? { id: latest.id, status: latest.status, statusText: latest.statusText } : null,
        settled: kept === total && latest?.status === 'current',
      };
    }),
  );
  return rows.filter((r): r is OverviewRow => r !== null);
}
