// Which updates ship together is usually in Jira already, as the fix version of their work
// items. This decides every planned version as one release, and finds the change requests in
// it that name a braking value but were never assessed.

import { loadCatalog } from '../approvals/load';
import type { JiraRelease, PlannedIssue } from '../jira/port';
import type { StoredUpdate } from '../store/types';
import { visibleUpdates, type AccessDeps } from './access';
import { changeText } from './describe';
import { readChange } from './read-change';
import { decideRelease } from './release';
import { openCatalogs } from './work-item';

export interface PlannedApproval {
  approvalId: string;
  approvalName: string;
  updateIds: string[];
  /** Null while the updates cannot be decided together. */
  kept: number | null;
  total: number | null;
  runsNeeded: number | null;
  /** Tests that count in every update alone, but not in the release. */
  lost: number;
  /** Why there is no answer, in words. */
  conflicts: string[];
}

export interface PlannedRelease extends JiraRelease {
  approvals: PlannedApproval[];
  /** Work items in the release that name a braking value and that Warrant does not know. */
  notAssessed: Array<{ issueKey: string; summary: string; names: string[] }>;
}

export interface PlannedReleases {
  releases: PlannedRelease[];
  /** True when there were more work items than one page can read. */
  more: boolean;
}

async function decide(deps: AccessDeps, updates: StoredUpdate[]): Promise<PlannedApproval> {
  const updateIds = updates.map((u) => u.id).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const { approvalId } = updates[0]!;
  const open = { approvalId, updateIds, kept: null, total: null, runsNeeded: null, lost: 0 };
  const decided = await decideRelease(deps, updates);
  if (!decided.ok) {
    const catalog = await loadCatalog(deps.store, approvalId);
    return { ...open, approvalName: catalog?.approval.name ?? approvalId, conflicts: [decided.error] };
  }
  const { approvalName, conflicts, together } = decided.release;
  if (!together) return { ...open, approvalName, conflicts };
  const { kept, total, runsNeeded, lost } = together;
  return { approvalId, approvalName, updateIds, kept, total, runsNeeded, lost: updates.length > 1 ? lost.length : 0, conflicts };
}

/** Every version not out yet that has a braking change in it, the next one first. */
export async function plannedReleases(deps: AccessDeps, projectId: string | null): Promise<PlannedReleases> {
  const updates = await visibleUpdates(deps, await deps.store.listUpdates());
  const issues = updates.length > 0 ? await deps.jira.readIssues(updates.map((u) => u.issueId)) : new Map();
  const projects = new Set([...(projectId ? [projectId] : []), ...[...issues.values()].map((i) => i.projectId)]);
  if (projects.size === 0) return { releases: [], more: false };

  const { issues: planned, more } = await deps.jira.planned([...projects]);
  const tracked = new Map(updates.map((u) => [u.issueId, u]));
  const catalogs = planned.some((i) => !i.marked) ? await openCatalogs(deps) : [];
  /** What a work item changes in any approval, one line per value. */
  const names = (i: PlannedIssue): string[] => {
    const lines = catalogs.flatMap((catalog) => {
      const read = readChange(`${i.summary}\n${i.text}`, catalog);
      return [...read.changes.map((c) => changeText(catalog, c.key, c.approved, c.to)), ...read.unclear.map((u) => `${u.label}: new value unclear`)];
    });
    return [...new Set(lines)];
  };

  const versions = new Map(planned.flatMap((i) => i.releases.map((r) => [r.id, r] as const)));
  const releases = await Promise.all(
    [...versions.values()].map(async (version): Promise<PlannedRelease> => {
      const inside = planned.filter((i) => i.releases.some((r) => r.id === version.id));
      const byApproval = new Map<string, StoredUpdate[]>();
      for (const i of inside) {
        const update = tracked.get(i.id);
        if (update) byApproval.set(update.approvalId, [...(byApproval.get(update.approvalId) ?? []), update]);
      }
      return {
        ...version,
        approvals: await Promise.all([...byApproval.values()].map((of) => decide(deps, of))),
        notAssessed: inside
          .filter((i) => !i.marked)
          .map((i) => ({ issueKey: i.key, summary: i.summary, names: names(i) }))
          .filter((i) => i.names.length > 0),
      };
    }),
  );
  const day = (r: PlannedRelease) => r.date ?? '9999';
  return {
    releases: releases
      .filter((r) => r.approvals.length + r.notAssessed.length > 0)
      .sort((a, b) => day(a).localeCompare(day(b)) || a.name.localeCompare(b.name, 'en', { numeric: true })),
    more,
  };
}
