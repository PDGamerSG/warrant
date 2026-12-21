// What several updates of one approval come to when one car gets them all.

import type { Catalog, StoredEvidence } from '../approvals/catalog';
import { runsNeeded } from '../engine/effort';
import { mergeRelease, type MergedRelease, type ReleaseConflict } from '../engine/release';
import { applyChange, type BuildChange } from '../engine/revision';
import type { Build, CaseResult } from '../engine/types';
import type { CreateOnceDeps } from '../jira/create-once';
import type { IssuePlan } from '../jira/preflight';
import type { StoredUpdate } from '../store/types';
import { listed, withUnit } from '../view/format';
import { visibleUpdates, type AccessDeps } from './access';
import { createUpdate, type CreateUpdateOutcome } from './create';
import { loadReviews, type Review } from './review';
import { decideChange, trialView } from './trial';

/** Enough for one release train, and few enough to decide at once. */
export const MOST_IN_RELEASE = 10;
/** How many other updates one page is checked against, the newest first. */
const MOST_NEIGHBOURS = 12;

export interface ReleaseView {
  approvalId: string;
  approvalName: string;
  /** Each update alone, as its own page shows it. */
  parts: Array<{ updateId: string; revision: number; issueKey: string; summary: string; kept: number; total: number; runsNeeded: number }>;
  /** Values the updates set differently, in words. While there is one, nothing can be decided. */
  conflicts: string[];
  together: {
    changes: string[];
    kept: number;
    total: number;
    runsNeeded: number;
    onHold: number;
    /** Cases that keep their evidence in every update alone, but not in the release. */
    lost: Array<{ caseId: string; caseLabel: string; why: string }>;
  } | null;
}

export type ReleaseOutcome = { ok: true; release: ReleaseView } | { ok: false; error: string };

export type ReleaseRisk =
  | { updateId: string; conflict: string }
  | { updateId: string; kept: number; total: number; runsNeeded: number; lost: number };

const isKept = (c: CaseResult) => c.state.startsWith('carried-forward');
const keptIn = (cases: CaseResult[]) => cases.filter(isKept).length;
const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id, 'en', { numeric: true });

/** The current reviews of updates of one approval, read once for all of them. */
async function reviewsOf({ store }: Pick<AccessDeps, 'store'>, updates: StoredUpdate[]): Promise<Review[] | null> {
  const reviews = await loadReviews(store, updates);
  return reviews.length === updates.length ? reviews : null;
}

/** What the merging needs of a review. */
type Decided = Pick<Review, 'catalog' | 'stored' | 'input' | 'result'> & { update: Pick<StoredUpdate, 'id'> };

/** Changes can only be merged when they change the same software. */
const sameStart = (a: Decided, b: Decided) => a.catalog.baseline.id === b.catalog.baseline.id;

const mergeOf = (reviews: Decided[]): MergedRelease =>
  mergeRelease(reviews[0]!.catalog.baseline, reviews.map((r) => ({ updateId: r.update.id, build: r.input.revision.toBuild })));

function conflictText(catalog: Review['catalog'], { key, values }: ReleaseConflict): string {
  const def = [...catalog.parameters, ...catalog.components].find((d) => d.key === key);
  const unit = catalog.parameters.find((p) => p.key === key)?.unit;
  return `${def?.label ?? key}: ${values.map((v) => `${withUnit(v.value, unit)} in ${v.updateId}`).join(', ')}`;
}

/** The release decided by the same rule as one update. */
function decideTogether(reviews: Decided[], { change }: MergedRelease): NonNullable<ReleaseView['together']> {
  const { catalog, stored, input } = reviews[0]!;
  const trial = decideChange(catalog, stored, change, input.asOf);
  const { changes, kept, total, runsNeeded: runs, onHold, open } = trialView(trial);
  const keptAlone = new Set(trial.result.cases.filter((_, i) => reviews.every((r) => isKept(r.result.cases[i]!))).map((c) => c.caseId));
  return {
    changes,
    kept,
    total,
    runsNeeded: runs,
    onHold,
    lost: open.filter((c) => keptAlone.has(c.caseId)).map(({ caseId, caseLabel, why }) => ({ caseId, caseLabel, why })),
  };
}

type Together = { ok: true; reviews: Review[] } | { ok: false; error: string };

async function openTogether(deps: AccessDeps, updateIds: string[]): Promise<Together> {
  const ids = [...new Set(updateIds)].sort((a, b) => byId({ id: a }, { id: b }));
  if (ids.length < 2) return { ok: false, error: 'Choose at least two updates.' };
  const open = await visibleUpdates(deps, await deps.store.listUpdates());
  const updates: StoredUpdate[] = [];
  for (const id of ids) {
    const update = open.find((u) => u.id === id);
    if (!update) return { ok: false, error: `There is no update ${id} that you can open in Jira.` };
    updates.push(update);
  }
  return decidable(deps, updates);
}

/** Reads the reviews of updates that can be decided as one release. */
async function decidable(deps: Pick<AccessDeps, 'store'>, updates: StoredUpdate[]): Promise<Together> {
  if (updates.length > MOST_IN_RELEASE) return { ok: false, error: `Warrant decides at most ${MOST_IN_RELEASE} updates as one release.` };
  if (new Set(updates.map((u) => u.approvalId)).size > 1) {
    return { ok: false, error: 'These updates belong to different approvals. A release is checked against one approval at a time.' };
  }
  const reviews = await reviewsOf(deps, updates);
  if (reviews?.some((r) => !sameStart(r, reviews[0]!))) {
    return { ok: false, error: 'These updates start from different approved software. Move the older ones to the newest first.' };
  }
  return reviews ? { ok: true, reviews } : { ok: false, error: 'The approval behind these updates is missing.' };
}

/** Decides several updates as one release, beside each of them alone. Saves nothing. */
export async function checkRelease(deps: AccessDeps, updateIds: string[]): Promise<ReleaseOutcome> {
  const opened = await openTogether(deps, updateIds);
  return opened.ok ? { ok: true, release: releaseView(opened.reviews) } : opened;
}

/** The same for updates of one approval that the caller has checked the viewer can open. One update is a release too. */
export async function decideRelease(
  deps: Pick<AccessDeps, 'store'>,
  updates: StoredUpdate[],
  requests: Array<{ issueKey: string; change: BuildChange }> = [],
): Promise<{ ok: true; release: ReleaseView; withRequests: WithRequests | null } | { ok: false; error: string }> {
  const opened = await decidable(deps, [...updates].sort(byId));
  if (!opened.ok) return opened;
  return { ok: true, release: releaseView(opened.reviews), withRequests: requests.length > 0 ? togetherWith(opened.reviews, requests) : null };
}

/** A release with changes in it that are no updates yet. */
export interface WithRequests {
  issueKeys: string[];
  /** Null while the changes contradict each other. */
  kept: number | null;
  total: number | null;
  runsNeeded: number | null;
  conflicts: string[];
}

const togetherWith = (reviews: Review[], requests: Array<{ issueKey: string; change: BuildChange }>): WithRequests => {
  const { catalog, stored, input } = reviews[0]!;
  return requestsOn(catalog, stored, reviews.map((r) => ({ updateId: r.update.id, build: r.input.revision.toBuild })), requests, input.asOf);
};

function requestsOn(
  catalog: Catalog,
  stored: StoredEvidence,
  updates: Array<{ updateId: string; build: Build }>,
  requests: Array<{ issueKey: string; change: BuildChange }>,
  asOf: string,
): WithRequests {
  const issueKeys = requests.map((r) => r.issueKey);
  const { change, conflicts } = mergeRelease(catalog.baseline, [
    ...updates,
    ...requests.map((r) => ({ updateId: r.issueKey, build: applyChange(catalog.baseline, r.change, 'not-saved', 0) })),
  ]);
  if (conflicts.length > 0) return { issueKeys, kept: null, total: null, runsNeeded: null, conflicts: conflicts.map((c) => conflictText(catalog, c)) };
  const { kept, total, runsNeeded: runs } = trialView(decideChange(catalog, stored, change, asOf));
  return { issueKeys, kept, total, runsNeeded: runs, conflicts: [] };
}

/** A release that holds nothing but requests: decided on the approved software alone. */
export function decideRequests(catalog: Catalog, stored: StoredEvidence, requests: Array<{ issueKey: string; change: BuildChange }>, asOf: string): WithRequests {
  return requestsOn(catalog, stored, [], requests, asOf);
}

function releaseView(reviews: Review[]): ReleaseView {
  const { catalog } = reviews[0]!;
  const merged = mergeOf(reviews);
  return {
    approvalId: catalog.approval.id,
    approvalName: catalog.approval.name,
    parts: reviews.map((r) => ({
      updateId: r.update.id,
      revision: r.revision.revision,
      issueKey: r.update.issueKey,
      summary: r.update.summary,
      kept: keptIn(r.result.cases),
      total: r.result.cases.length,
      runsNeeded: runsNeeded(r.result.cases),
    })),
    conflicts: merged.conflicts.map((c) => conflictText(catalog, c)),
    together: merged.conflicts.length > 0 ? null : decideTogether(reviews, merged),
  };
}

/** Every other update of the approval, the newest first. */
async function neighbours(deps: AccessDeps, approvalId: string, except: string | null): Promise<StoredUpdate[]> {
  const open = await visibleUpdates(deps, await deps.store.listUpdates());
  return open
    .filter((u) => u.approvalId === approvalId && u.id !== except)
    .sort(byId)
    .reverse()
    .slice(0, MOST_NEIGHBOURS);
}

/** The other updates that this one cannot share a release with, or only at the cost of evidence. Newest first. */
export async function releaseRisks(deps: AccessDeps, mine: StoredUpdate): Promise<ReleaseRisk[]> {
  const others = await neighbours(deps, mine.approvalId, mine.id);
  const reviews = others.length > 0 ? await reviewsOf(deps, [mine, ...others]) : null;
  return reviews ? risksAmong(reviews[0]!, reviews.slice(1)) : [];
}

/** The same for a change that is not an update yet. */
export async function riskOfChange(deps: AccessDeps, catalog: Catalog, change: BuildChange): Promise<ReleaseRisk[]> {
  const others = await neighbours(deps, catalog.approval.id, null);
  const reviews = others.length > 0 ? await reviewsOf(deps, others) : null;
  if (!reviews) return [];
  const { stored } = reviews[0]!;
  const { input, result } = decideChange(catalog, stored, change);
  return risksAmong({ update: { id: 'this change' }, catalog, stored, input, result }, reviews);
}

function risksAmong(own: Decided, rest: Decided[]): ReleaseRisk[] {
  return rest.filter((other) => sameStart(own, other)).flatMap((other): ReleaseRisk[] => {
    const merged = mergeOf([own, other]);
    const [conflict] = merged.conflicts;
    if (conflict) return [{ updateId: other.update.id, conflict: conflictText(own.catalog, conflict) }];
    const { kept, total, runsNeeded: runs, lost } = decideTogether([own, other], merged);
    return lost.length > 0 ? [{ updateId: other.update.id, kept, total, runsNeeded: runs, lost: lost.length }] : [];
  });
}

/** Creates one update that carries every change of the release. */
export async function assessRelease(
  deps: CreateOnceDeps & { actor: string },
  plan: IssuePlan,
  updateIds: string[],
  retryOf: string | null,
): Promise<CreateUpdateOutcome> {
  const opened = await openTogether(deps, updateIds);
  if (!opened.ok) return opened;
  const { reviews } = opened;
  const { catalog } = reviews[0]!;
  const { change, conflicts } = mergeOf(reviews);
  if (conflicts.length > 0) return { ok: false, error: `These updates contradict each other. ${conflicts.map((c) => conflictText(catalog, c)).join('; ')}.` };
  if (Object.keys(change.parameters).length + Object.keys(change.components).length === 0) {
    return { ok: false, error: 'These updates change nothing in the approved software.' };
  }
  const updates = reviews.map((r) => r.update);
  return createUpdate(deps, plan, catalog, {
    title: `${listed(updates.map((u) => u.id))} in one release`,
    edits: change.parameters,
    components: change.components,
    retryOf,
    combines: updates.map((u) => ({ id: u.id, issueKey: u.issueKey })),
  });
}
