// Starting from a change request that is already in Jira: read the change out of it, answer
// before anything is saved, and then track that same work item instead of creating another.

import type { Catalog } from '../approvals/catalog';
import { loadCatalog, loadStoredEvidence } from '../approvals/load';
import { operationSubject } from '../approvals/subjects';
import type { BuildChange } from '../engine/revision';
import type { CreateOnceDeps } from '../jira/create-once';
import { UPDATE_PROPERTY } from '../jira/issues';
import { OPERATION_PROPERTY, type IssueRef } from '../jira/port';
import { SAMPLE_CATALOG } from '../sample/aeb-sample';
import type { Store } from '../store/types';
import { issueSummary } from '../view/issue-summary';
import type { AccessDeps } from './access';
import { nextUpdateId, storeFirstRevision } from './create';
import { readChange, readWithComments, type IssueWords, type ReadChange } from './read-change';
import { decideChange, trialView, type TrialView } from './trial';

/** What Warrant already knows a work item as. */
export type Tracked =
  | { kind: 'update'; updateId: string }
  | { kind: 'task'; updateId: string }
  | { kind: 'approval'; approvalId: string };

export interface WorkItemReading {
  issue: IssueRef & { summary: string };
  canEdit: boolean;
  tracked: Tracked | null;
  /** The approval the change is read against. */
  approvalId: string;
  approvalName: string;
  /** Approvals whose values or components the text changes, the best fit first. */
  fits: Array<{ id: string; name: string; changes: number; /** Changes that start, in the text, from another value than this approval has. */ startElsewhere: number }>;
  read: ReadChange;
}

async function trackedAs(store: Store, issueId: string): Promise<Tracked | null> {
  const s = await issueSummary(store, issueId);
  if (!s) return null;
  return s.kind === 'approval' ? { kind: s.kind, approvalId: s.approvalId } : { kind: s.kind, updateId: s.updateId };
}

/** The sample, and every approval the signed-in user can open. */
export async function openCatalogs({ store, jira }: AccessDeps): Promise<Catalog[]> {
  const own = await store.listApprovals();
  const visible = own.length > 0 ? await jira.readIssues(own.map((a) => a.issueId)) : new Map();
  const catalogs = await Promise.all(own.filter((a) => visible.has(a.issueId)).map((a) => loadCatalog(store, a.id)));
  return [SAMPLE_CATALOG, ...catalogs.filter((c): c is Catalog => c !== null)];
}

/** The approvals a team works with: its own first, and the bundled sample only once someone has loaded it. */
export async function catalogsInUse(deps: AccessDeps): Promise<Catalog[]> {
  const [catalogs, updates] = await Promise.all([openCatalogs(deps), deps.store.listUpdates()]);
  const [sample, ...own] = catalogs;
  return updates.some((u) => u.approvalId === sample!.approval.id) ? [...own, sample!] : own;
}

/** The approvals a change can be about. The bundled sample stands in only where there is nothing else, so that a new site can try it. */
export async function catalogsToRead(deps: AccessDeps): Promise<Catalog[]> {
  const inUse = await catalogsInUse(deps);
  return inUse.length > 0 ? inUse : [SAMPLE_CATALOG];
}

/** What was read, as a change of the approved software. */
export function changeIn({ changes }: Pick<ReadChange, 'changes'>): BuildChange {
  const pick = (kind: 'parameter' | 'component') => changes.filter((c) => c.kind === kind).map((c) => [c.key, c.to] as const);
  return { parameters: Object.fromEntries(pick('parameter')), components: Object.fromEntries(pick('component')) as Record<string, string> };
}

/** Reads what the user says, or a work item with its comments, against every approval that is open to the user. */
export function readAgainst(
  catalogs: Catalog[],
  source: string | IssueWords,
  wanted?: string,
  reader: typeof readChange = readChange,
): Omit<WorkItemReading, 'issue' | 'canEdit' | 'tracked'> {
  const readings = catalogs.map((catalog) => ({ catalog, read: typeof source === 'string' ? reader(source, catalog, true) : readWithComments(source, catalog, reader) }));
  const fits = readings
    .filter((r) => r.read.changes.length > 0)
    // "From 2.0 s to 2.2 s" is about the vehicle that has 2.0 s now.
    .sort((a, b) => b.read.changes.length - a.read.changes.length || a.read.startElsewhere - b.read.startElsewhere)
    .map((r) => ({ id: r.catalog.approval.id, name: r.catalog.approval.name, changes: r.read.changes.length, startElsewhere: r.read.startElsewhere }));
  const chosen =
    readings.find((r) => r.catalog.approval.id === wanted) ??
    readings.find((r) => r.catalog.approval.id === fits[0]?.id) ??
    readings.find((r) => r.read.unclear.length > 0) ??
    readings[0]!;
  return { approvalId: chosen.catalog.approval.id, approvalName: chosen.catalog.approval.name, fits, read: chosen.read };
}

/** Reads the change out of a work item the user can open. Saves nothing. */
export async function readWorkItem(
  deps: AccessDeps,
  issueIdOrKey: string,
  approvalId?: string,
): Promise<({ ok: true } & WorkItemReading) | { ok: false; error: string }> {
  const issue = await deps.jira.readText(issueIdOrKey);
  if (!issue) return { ok: false, error: `There is no work item ${issueIdOrKey} that you can open.` };
  const [canEdit, tracked, catalogs, comments] = await Promise.all([
    deps.jira.canEdit(issue.id),
    trackedAs(deps.store, issue.id),
    approvalId ? openCatalogs(deps) : catalogsToRead(deps),
    deps.jira.commentsOf([issue.id]),
  ]);
  return {
    ok: true,
    issue: { id: issue.id, key: issue.key, summary: issue.summary },
    canEdit,
    tracked,
    ...readAgainst(catalogs, { summary: issue.summary, text: issue.text, comments: comments.get(issue.id) ?? [] }, approvalId),
  };
}

/** The answer for a change of an approval's software. Saves nothing. */
export async function tryChange({ store }: Pick<AccessDeps, 'store'>, catalog: Catalog, change: BuildChange): Promise<TrialView> {
  return trialView(decideChange(catalog, await loadStoredEvidence(store, catalog.approval.id), change));
}

/** While another request may still be at work on the same issue. */
const BUSY_MS = 60_000;

export type TrackOutcome = { ok: true; updateId: string; issueKey: string } | { ok: false; error: string };

/** Makes an existing work item the update: no new issue, and its text stays as it is. */
export async function trackWorkItem(
  deps: CreateOnceDeps & { actor: string },
  catalog: Catalog,
  request: { issue: IssueRef; change: BuildChange },
): Promise<TrackOutcome> {
  const { store, jira } = deps;
  const { issue, change } = request;
  if (!(await jira.canEdit(issue.id))) return { ok: false, error: `Only people who can edit ${issue.key} can assess it.` };
  const tracked = await trackedAs(store, issue.id);
  if (tracked) {
    const as = { update: 'already assessed as', task: 'a re-test task of', approval: 'approval' }[tracked.kind];
    return { ok: false, error: `${issue.key} is ${as} ${tracked.kind === 'approval' ? `${tracked.approvalId} in Warrant` : tracked.updateId}.` };
  }

  const approvalId = catalog.approval.id;
  const { record, fresh } = await store.claimOperation(operationSubject('update', approvalId, `issue-${issue.id}`), deps.newId(), deps.nowMs());
  if (!fresh && record.state !== 'failed' && deps.nowMs() - record.updatedMs < BUSY_MS) {
    return { ok: false, error: `${issue.key} is being set up already. Reload in a minute.` };
  }
  await store.updateOperation(record.id, { state: 'pending' }, deps.nowMs());
  try {
    const updateId = await nextUpdateId(store);
    const summary = (await jira.readText(issue.id))?.summary.trim().slice(0, 120) || `Change in ${issue.key}`;
    await jira.setProperty(issue.id, UPDATE_PROPERTY, { updateId });
    await jira.setProperty(issue.id, OPERATION_PROPERTY, { operationId: record.id });
    await storeFirstRevision(deps, catalog, change, { id: updateId, summary, issue });
    await store.updateOperation(record.id, { state: 'created', issueId: issue.id, issueKey: issue.key }, deps.nowMs());
    return { ok: true, updateId, issueKey: issue.key };
  } catch (error) {
    await store.updateOperation(record.id, { state: 'failed' }, deps.nowMs());
    throw error;
  }
}

