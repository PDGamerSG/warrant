// Every update at a glance, for the overview and the dashboard gadget.

import { runsNeeded } from '../engine/effort';
import type { RecordView } from '../records/record-labels';
import { toRecordViews } from '../records/record-view';
import { toUpdateView } from '../view/update-view';
import { visibleUpdates, type AccessDeps } from './access';
import { loadReviews } from './review';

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

export interface Overview {
  /** The newest ones. */
  rows: OverviewRow[];
  /** How many there are that the viewer can open. */
  total: number;
}

export async function overview(deps: AccessDeps): Promise<Overview> {
  const { store } = deps;
  const open = (await visibleUpdates(deps, await store.listUpdates())).sort((a, b) => b.createdMs - a.createdMs);
  const updates = open.slice(0, MOST);
  const [reviews, latest] = await Promise.all([loadReviews(store, updates), store.listLatestRecordsOf(updates.map((u) => u.id))]);
  const records = new Map(latest.map((r) => [r.updateId, r]));
  const rows = reviews.map((review): OverviewRow => {
    const { update, revision, input, result } = review;
    const view = toUpdateView(result, input);
    const total = view.rows.length;
    const kept = view.rows.filter((r) => r.state.startsWith('carried-forward')).length;
    const record = records.get(update.id);
    const [assessment] = record ? toRecordViews([record], review) : [];
    return {
      updateId: update.id,
      issueKey: update.issueKey,
      summary: update.summary,
      approvalId: update.approvalId,
      approvalName: input.approval.name,
      revision: revision.revision,
      change: [...view.changes, ...view.componentChanges].map((c) => `${c.label} ${c.from} to ${c.to}`).join('; ') || 'No change',
      kept,
      total,
      runsNeeded: runsNeeded(result.cases),
      onHold: result.counts['on-hold'],
      assessment: assessment ? { id: assessment.id, status: assessment.status, statusText: assessment.statusText } : null,
      settled: kept === total && assessment?.status === 'current',
    };
  });
  return { rows, total: open.length };
}
