// What Jira already knows and nobody has told Warrant: which updates ship together, as the
// fix version of their work items, and which open work items name a braking value without
// ever having been assessed. Everything is read as the signed-in user, and nothing is saved.

import { today, type Catalog, type StoredEvidence } from '../approvals/catalog';
import { loadCatalog, loadStoredEvidence } from '../approvals/load';
import { paceOf } from '../approvals/pace';
import { booking, type Booking } from '../engine/track';
import type { BuildChange } from '../engine/revision';
import type { JiraRelease, PlannedIssue } from '../jira/port';
import type { StoredUpdate } from '../store/types';
import { visibleUpdates, type AccessDeps } from './access';
import { changeText } from './describe';
import { namesToSearch, readForBraking } from './read-change';
import { decideRelease, decideRequests, type WithRequests } from './release';
import { decideChange, trialView } from './trial';
import { catalogsInUse, changeIn, readAgainst } from './work-item';

export interface PlannedApproval {
  approvalId: string;
  approvalName: string;
  /** Empty when the release holds only requests nobody has assessed. */
  updateIds: string[];
  /** Null while the updates cannot be decided together. */
  kept: number | null;
  total: number | null;
  runsNeeded: number | null;
  /** Tests that count in every update alone, but not in the release. */
  lost: number;
  /** Why there is no answer, in words. */
  conflicts: string[];
  /** The same release with the changes nobody has assessed in it. Null when there are none that can be read. */
  withRequests: (WithRequests & { track: Booking | null }) | null;
  /** Days on the test track, and when to start. Null while the team's pace or the answer is unknown. */
  track: Booking | null;
}

/** A work item that names a braking value or a component, and that Warrant does not know. */
export interface ChangeRequest {
  issueKey: string;
  summary: string;
  names: string[];
  /** Names of the planned releases it is in. */
  releases: string[];
  /** The answer for the change alone. Null while its new value cannot be read with certainty. */
  answer: { approvalName: string; kept: number; total: number; runsNeeded: number } | null;
}

export interface PlannedRelease extends JiraRelease {
  approvals: PlannedApproval[];
  /** Change requests in it that nobody has assessed. They are not part of the numbers. */
  notAssessed: ChangeRequest[];
}

export interface JiraWork {
  releases: PlannedRelease[];
  /** Every change request nobody has assessed, in a release or not. */
  requests: ChangeRequest[];
  /** True when there were more work items than one page can read. */
  more: boolean;
}

/** Change requests answered on one page. */
const MOST_REQUESTS = 40;
/** Work items whose comments are read as well, the newest first. */
const MOST_DISCUSSED = 100;

const byNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

async function decide(deps: AccessDeps, updates: StoredUpdate[], requests: ReadRequest[], due: string | null, on: string): Promise<PlannedApproval> {
  const updateIds = updates.map((u) => u.id).sort(byNumber);
  const { approvalId } = updates[0]!;
  const open = { approvalId, updateIds, kept: null, total: null, runsNeeded: null, lost: 0, withRequests: null, track: null };
  const mine = requests.flatMap((r) => (r.approvalId === approvalId && r.change ? [{ issueKey: r.request.issueKey, change: r.change }] : []));
  const [decided, pace] = await Promise.all([decideRelease(deps, updates, mine), paceOf(deps.store, approvalId)]);
  if (!decided.ok) {
    const catalog = await loadCatalog(deps.store, approvalId);
    return { ...open, approvalName: catalog?.approval.name ?? approvalId, conflicts: [decided.error] };
  }
  const { approvalName, conflicts, together } = decided.release;
  const trackOf = (runs: number | null) => (pace && runs !== null ? booking(runs, pace, due, on) : null);
  const withRequests = decided.withRequests && { ...decided.withRequests, track: trackOf(decided.withRequests.runsNeeded) };
  if (!together) return { ...open, approvalName, conflicts, withRequests };
  const { kept, total, runsNeeded, lost } = together;
  return { approvalId, approvalName, updateIds, kept, total, runsNeeded, lost: updates.length > 1 ? lost.length : 0, conflicts, withRequests, track: trackOf(runsNeeded) };
}

interface ReadRequest {
  issue: PlannedIssue;
  request: ChangeRequest;
  approvalId: string;
  /** Null while its value cannot be read with certainty. */
  change: BuildChange | null;
}

/** Reads one work item against the approvals. Null when it names nothing of them. */
async function readRequest(
  catalogs: Catalog[],
  evidenceOf: (approvalId: string) => Promise<StoredEvidence>,
  issue: PlannedIssue,
  comments: readonly string[],
  /** Approvals of the updates it ships with. They decide where the text fits several. */
  beside: ReadonlySet<string>,
): Promise<ReadRequest | null> {
  const nearest = [...catalogs].sort((a, b) => Number(beside.has(b.approval.id)) - Number(beside.has(a.approval.id)));
  const { approvalId, read } = readAgainst(nearest, { summary: issue.summary, text: issue.text, comments }, undefined, readForBraking);
  if (read.changes.length + read.unclear.length === 0) return null;
  const catalog = catalogs.find((c) => c.approval.id === approvalId)!;
  const change = read.unclear.length === 0 ? changeIn(read) : null;
  const trial = change && trialView(decideChange(catalog, await evidenceOf(approvalId), change));
  const request: ChangeRequest = {
    issueKey: issue.key,
    summary: issue.summary,
    names: [
      ...read.changes.map((c) => changeText(catalog, c.key, c.approved, c.to)),
      ...[...new Set(read.unclear.map((u) => u.label))].map((label) => `${label}: new value unclear`),
    ],
    releases: issue.releases.map((r) => r.name),
    answer: trial && { approvalName: catalog.approval.name, kept: trial.kept, total: trial.total, runsNeeded: trial.runsNeeded },
  };
  return { issue, request, approvalId, change };
}

/** The planned releases and the change requests in the spaces of the user's updates, and in the given one. */
export async function jiraWork(deps: AccessDeps, projectId: string | null, on: string = today()): Promise<JiraWork> {
  const stored = await deps.store.listUpdates();
  const updates = await visibleUpdates(deps, stored);
  const issues = updates.length > 0 ? await deps.jira.readIssues(updates.map((u) => u.issueId)) : new Map();
  const projects = [...new Set([...(projectId ? [projectId] : []), ...[...issues.values()].map((i) => i.projectId)])];
  if (projects.length === 0) return { releases: [], requests: [], more: false };

  const catalogs = await catalogsInUse(deps);
  const [planned, naming] = await Promise.all([deps.jira.planned(projects), deps.jira.naming(projects, namesToSearch(catalogs))]);
  const all = [...new Map([...planned.issues, ...naming.issues].map((i) => [i.id, i])).values()];

  // Read once for each approval, however many requests are about it.
  const evidence = new Map<string, Promise<StoredEvidence>>();
  const evidenceOf = (approvalId: string) => {
    if (!evidence.has(approvalId)) evidence.set(approvalId, loadStoredEvidence(deps.store, approvalId));
    return evidence.get(approvalId)!;
  };
  const known = new Set(stored.map((u) => u.issueId));
  const unknown = catalogs.length > 0 ? all.filter((i) => !i.written && !known.has(i.id)) : [];
  const tracked = new Map(updates.map((u) => [u.issueId, u]));
  const beside = (issue: PlannedIssue) => {
    const releases = new Set(issue.releases.map((r) => r.id));
    return new Set(planned.issues.filter((i) => i.releases.some((r) => releases.has(r.id))).flatMap((i) => tracked.get(i.id)?.approvalId ?? []));
  };
  // The description alone is still worth an answer when the comments cannot be read.
  const comments = unknown.length > 0 ? await deps.jira.commentsOf(unknown.slice(0, MOST_DISCUSSED).map((i) => i.id)).catch(() => new Map<string, string[]>()) : new Map<string, string[]>();
  const read = await Promise.all(unknown.map((issue) => readRequest(catalogs, evidenceOf, issue, comments.get(issue.id) ?? [], beside(issue))));
  const requests = read.filter((r): r is ReadRequest => r !== null);

  const versions = new Map(planned.issues.flatMap((i) => i.releases.map((r) => [r.id, r] as const)));
  const releases = await Promise.all(
    [...versions.values()].map(async (version): Promise<PlannedRelease> => {
      const isIn = (i: PlannedIssue) => i.releases.some((r) => r.id === version.id);
      const inside = requests.filter((r) => isIn(r.issue));
      const byApproval = new Map<string, StoredUpdate[]>();
      for (const i of planned.issues.filter(isIn)) {
        const update = tracked.get(i.id);
        if (update) byApproval.set(update.approvalId, [...(byApproval.get(update.approvalId) ?? []), update]);
      }
      // Requests alone make a release too. Their approvals have no update in it yet.
      const alone = [...new Set(inside.flatMap((r) => (r.change ? [r.approvalId] : [])))].filter((id) => !byApproval.has(id));
      const onlyRequests = alone.map(async (approvalId): Promise<PlannedApproval> => {
        const catalog = catalogs.find((c) => c.approval.id === approvalId)!;
        const mine = inside.flatMap((r) => (r.approvalId === approvalId && r.change ? [{ issueKey: r.request.issueKey, change: r.change }] : []));
        const [stored, pace] = await Promise.all([evidenceOf(approvalId), paceOf(deps.store, approvalId)]);
        const decided = decideRequests(catalog, stored, mine, on);
        const track = pace && decided.runsNeeded !== null ? booking(decided.runsNeeded, pace, version.date, on) : null;
        return { approvalId, approvalName: catalog.approval.name, updateIds: [], kept: null, total: null, runsNeeded: null, lost: 0, conflicts: [], withRequests: { ...decided, track }, track: null };
      });
      return {
        ...version,
        approvals: await Promise.all([...[...byApproval.values()].map((of) => decide(deps, of, inside, version.date, on)), ...onlyRequests]),
        notAssessed: inside.map((r) => r.request),
      };
    }),
  );
  const day = (r: PlannedRelease) => r.date ?? '9999';
  return {
    releases: releases
      .filter((r) => r.approvals.length + r.notAssessed.length > 0)
      .sort((a, b) => day(a).localeCompare(day(b)) || byNumber(a.name, b.name)),
    requests: requests.map((r) => r.request).slice(0, MOST_REQUESTS),
    more: planned.more || naming.more || requests.length > MOST_REQUESTS,
  };
}
