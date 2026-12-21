// Assumptions people add to an approval, and the end of any assumption. Both are
// append-only: a range is never edited, it is withdrawn and a new one is added.

import type { Assumption } from '../engine/types';
import { influencesGroup } from '../engine/evaluate';
import { ALL_GROUPS } from '../engine/regulation';
import type { Store } from '../store/types';
import { allAssumptions, allStatements, today, type Catalog } from './catalog';
import { splitEntries } from './load';

export interface AssumptionDeps {
  store: Store;
  nowMs: () => number;
  /** Account id of the reviewer. */
  actor: string;
}

export interface NewAssumption {
  parameter: string;
  lo: number;
  hi: number;
  caseIds: string[];
  basis: string;
  /** Last day it applies, or null for no end. */
  expiresAt: string | null;
}

export type AssumptionOutcome = { ok: true; id: string } | { ok: false; error: string };

/** Added assumptions are numbered from here, so they never meet a bundled one. */
const FIRST = 100;

export async function addAssumption(deps: AssumptionDeps, catalog: Catalog, request: NewAssumption): Promise<AssumptionOutcome> {
  const { store } = deps;
  const { baseline, parameters, components } = catalog;
  const now = today(deps.nowMs());
  if (request.expiresAt && request.expiresAt < now) return { ok: false, error: 'The last valid day is in the past.' };
  const affectsBraking = (influences: string[] | null) => ALL_GROUPS.some((g) => influencesGroup(influences, g));
  const id = `EQ-${FIRST + (await store.nextSeq('assumption'))}`;
  const assumption: Assumption = {
    id,
    parameter: request.parameter,
    lo: request.lo,
    hi: request.hi,
    caseIds: request.caseIds,
    // It speaks for the approved software and nothing else: every other braking value is fixed.
    baseline: Object.fromEntries(
      parameters.filter((p) => p.key !== request.parameter && affectsBraking(p.influences)).map((p) => [p.key, baseline.parameters[p.key]!]),
    ),
    baselineComponents: Object.fromEntries(components.filter((c) => affectsBraking(c.influences)).map((c) => [c.key, baseline.components[c.key]!])),
    basis: request.basis,
    reviewer: deps.actor,
    byAccount: true,
    approvedAt: now,
    ...(request.expiresAt && { expiresAt: request.expiresAt }),
  };
  await store.insertAssumption(catalog.approval.id, assumption, deps.nowMs());
  await store.audit(
    { actor: deps.actor, action: 'assumption-added', subject: id, updateId: catalog.approval.id, detail: { parameter: request.parameter, lo: request.lo, hi: request.hi } },
    deps.nowMs(),
  );
  return { ok: true, id };
}

export async function withdrawAssumption(
  deps: AssumptionDeps,
  catalog: Catalog,
  request: { assumptionId: string; reason: string },
): Promise<AssumptionOutcome> {
  const { store } = deps;
  const approvalId = catalog.approval.id;
  const [entries, withdrawals] = await Promise.all([store.listAssumptions(approvalId), store.listWithdrawals(approvalId)]);
  const { assumptions, statements } = splitEntries(entries);
  const found = [...allAssumptions(catalog, { assumptions, withdrawals }), ...allStatements({ statements, withdrawals })].find((a) => a.id === request.assumptionId);
  if (!found) return { ok: false, error: `${request.assumptionId} is not an assumption of this approval.` };
  const date = today(deps.nowMs());
  const withdrawn = !found.withdrawnAt && (await store.insertWithdrawal(approvalId, { ...request, reviewer: deps.actor, date }));
  if (!withdrawn) return { ok: false, error: `${request.assumptionId} was withdrawn already.` };
  await store.audit(
    { actor: deps.actor, action: 'assumption-withdrawn', subject: request.assumptionId, updateId: approvalId, detail: { reason: request.reason } },
    deps.nowMs(),
  );
  return { ok: true, id: request.assumptionId };
}
