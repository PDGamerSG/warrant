// Before an assumption or a statement about a version is withdrawn: which updates rest on it, and what each would need
// without it. The same rule decides again with that one assumption left out.

import { allAssumptions, allStatements, type Catalog } from '../approvals/catalog';
import { loadStoredEvidence } from '../approvals/load';
import { runsNeeded } from '../engine/effort';
import { evaluateUpdate } from '../engine/evaluate';
import type { CaseResult } from '../engine/types';
import { visibleUpdates, type AccessDeps } from './access';
import { loadReviews } from './review';

/** Updates decided for one answer, the newest first. */
const MOST_READ = 100;

export interface RestingUpdate {
  updateId: string;
  issueKey: string;
  summary: string;
  /** Tests that count now and would not without the assumption. */
  testsLost: number;
  runsNow: number;
  runsWithout: number;
}

export type AssumptionImpact = { ok: true; updates: RestingUpdate[]; /** Older updates left out. */ notRead: number } | { ok: false; error: string };

const kept = (c: CaseResult) => c.state.startsWith('carried-forward');

export async function assumptionImpact(deps: AccessDeps, catalog: Catalog, assumptionId: string): Promise<AssumptionImpact> {
  const { store } = deps;
  const approvalId = catalog.approval.id;
  const stored = await loadStoredEvidence(store, approvalId);
  if (![...allAssumptions(catalog, stored), ...allStatements(stored)].some((a) => a.id === assumptionId)) return { ok: false, error: `${assumptionId} is not an assumption of this approval.` };

  const mine = await visibleUpdates(deps, (await store.listUpdates()).filter((u) => u.approvalId === approvalId));
  const newest = new Set([...mine].sort((a, b) => b.createdMs - a.createdMs).slice(0, MOST_READ));
  const reviews = await loadReviews(store, mine.filter((u) => newest.has(u)));
  const updates = reviews.flatMap(({ update, input, result }): RestingUpdate[] => {
    const without = evaluateUpdate({ ...input, evidence: { ...input.evidence, assumptions: input.evidence.assumptions.filter((a) => a.id !== assumptionId), statements: (input.evidence.statements ?? []).filter((s) => s.id !== assumptionId) } });
    const testsLost = result.cases.filter((c, i) => kept(c) && !kept(without.cases[i]!)).length;
    const [runsNow, runsWithout] = [runsNeeded(result.cases), runsNeeded(without.cases)];
    if (testsLost === 0 && runsNow === runsWithout) return [];
    return [{ updateId: update.id, issueKey: update.issueKey, summary: update.summary, testsLost, runsNow, runsWithout }];
  });
  return { ok: true, updates, notRead: mine.length - newest.size };
}
