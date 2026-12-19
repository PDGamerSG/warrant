// An approval as the "new update" form and the approvals page show it.

import type { Catalog, Tryable } from '../approvals/catalog';
import { influencesGroup } from '../engine/evaluate';
import { ALL_GROUPS, GROUP_LABEL, groupOfCase } from '../engine/regulation';
import { withUnit } from './format';

export interface ApprovalView {
  id: string;
  name: string;
  category: 'M1' | 'N1';
  groups: string[];
  vehicleVariant: string;
  testPlanRevision: string;
  rxswin: string;
  build: string;
  cases: number;
  runs: number;
  /** Braking values a new update can change. */
  values: Array<{ key: string; label: string; unit: string; approved: number; affects: string } & Tryable>;
  /** Every component of the approved software. */
  components: Array<{ key: string; label: string; approved: string; affects: string }>;
  /** Values that are shown but cannot be tried, such as a theme. */
  others: Array<{ label: string; approved: string; affects: string }>;
}

function affects(influences: string[] | null): string {
  const groups = ALL_GROUPS.filter((g) => influencesGroup(influences, g));
  if (groups.length === ALL_GROUPS.length) return 'every braking test';
  return groups.length === 0 ? 'no braking test' : `${groups.map((g) => GROUP_LABEL[g]).join(' and ')} tests`;
}

export function toApprovalView(catalog: Catalog): ApprovalView {
  const { approval, baseline, parameters, components, runs } = catalog;
  const used = new Set(approval.cases.map(groupOfCase));
  return {
    id: approval.id,
    name: approval.name,
    category: approval.cases[0]?.category ?? 'M1',
    groups: ALL_GROUPS.filter((g) => used.has(g)).map((g) => GROUP_LABEL[g]),
    vehicleVariant: approval.vehicleVariant,
    testPlanRevision: approval.testPlanRevision,
    rxswin: approval.rxswin,
    build: baseline.id,
    cases: approval.cases.length,
    runs: runs.length,
    values: parameters.flatMap((p) => {
      const approved = baseline.parameters[p.key];
      return p.tryable && typeof approved === 'number'
        ? [{ key: p.key, label: p.label, unit: p.unit, approved, affects: affects(p.influences), ...p.tryable }]
        : [];
    }),
    components: components.map((c) => ({ key: c.key, label: c.label, approved: baseline.components[c.key]!, affects: affects(c.influences) })),
    others: parameters
      .filter((p) => !p.tryable)
      .map((p) => ({ label: p.label, approved: withUnit(baseline.parameters[p.key], p.unit), affects: affects(p.influences) })),
  };
}
