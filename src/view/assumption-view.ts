import { allAssumptions, allStatements, type Catalog, type StoredEvidence } from '../approvals/catalog';
import { caseLabel } from '../engine/regulation';
import type { Assumption, UpdateResult } from '../engine/types';
import { isInForce } from '../engine/versions';

export interface AssumptionRow {
  id: string;
  parameter: string;
  range: string;
  cases: string[];
  basis: string;
  /** A name, or an account id when `byAccount` is set. */
  reviewer: string;
  byAccount: boolean;
  approvedAt: string;
  expiresAt: string | null;
  status: 'active' | 'expired' | 'withdrawn' | 'not-yet';
  statusText: string;
  withdrawal: { reason: string; reviewer: string; date: string } | null;
  /** Cases of the update on the page that rest on it now. */
  carries: number;
}

function statusOf(a: Assumption, asOf: string): Pick<AssumptionRow, 'status' | 'statusText'> {
  if (a.withdrawnAt && a.withdrawnAt <= asOf) return { status: 'withdrawn', statusText: `Withdrawn ${a.withdrawnAt}` };
  if (a.expiresAt && a.expiresAt < asOf) return { status: 'expired', statusText: `Expired after ${a.expiresAt}` };
  if (a.approvedAt > asOf) return { status: 'not-yet', statusText: `Starts ${a.approvedAt}` };
  return { status: 'active', statusText: a.expiresAt ? `Active until ${a.expiresAt}` : 'Active' };
}

export function toAssumptionRows(catalog: Catalog, stored: StoredEvidence, result: UpdateResult, asOf: string): AssumptionRow[] {
  const labels = new Map(catalog.approval.cases.map((c) => [c.id, caseLabel(c)]));
  const ended = new Map(stored.withdrawals.map((w) => [w.assumptionId, w]));
  return allAssumptions(catalog, stored).map((a): AssumptionRow => {
    const parameter = catalog.parameters.find((p) => p.key === a.parameter);
    const w = ended.get(a.id);
    return {
      id: a.id,
      parameter: parameter?.label ?? a.parameter,
      range: `${a.lo}–${a.hi}${parameter?.unit ? ` ${parameter.unit}` : ''}`,
      cases: a.caseIds.map((id) => labels.get(id) ?? id),
      basis: a.basis,
      reviewer: a.reviewer,
      byAccount: a.byAccount === true,
      approvedAt: a.approvedAt,
      expiresAt: a.expiresAt ?? null,
      ...statusOf(a, asOf),
      withdrawal: w ? { reason: w.reason, reviewer: w.reviewer, date: w.date } : null,
      carries: result.cases.filter((c) => c.assumptionId === a.id && c.state === 'carried-forward-under-assumption').length,
    };
  });
}

/** A statement about a version, as the page lists it. */
export interface StatementRow {
  id: string;
  /** Such as "Braking controller 4.1.0 to 4.1.1". */
  what: string;
  basis: string;
  reviewer: string;
  byAccount: boolean;
  approvedAt: string;
  active: boolean;
  withdrawal: AssumptionRow['withdrawal'];
}

export function toStatementRows(catalog: Catalog, stored: StoredEvidence, asOf: string): StatementRow[] {
  const ended = new Map(stored.withdrawals.map((w) => [w.assumptionId, w]));
  return allStatements(stored).map((s): StatementRow => {
    const w = ended.get(s.id);
    return {
      id: s.id,
      what: `${catalog.components.find((c) => c.key === s.component)?.label ?? s.component} ${s.from} to ${s.to}`,
      basis: s.basis,
      reviewer: s.reviewer,
      byAccount: s.byAccount === true,
      approvedAt: s.approvedAt,
      active: isInForce(s, asOf),
      withdrawal: w ? { reason: w.reason, reviewer: w.reviewer, date: w.date } : null,
    };
  });
}
