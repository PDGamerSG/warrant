// An approval as the "new update" form and the approvals page show it.

import type { ApprovedSoftware } from '../approvals/approved';
import type { Catalog, Tryable } from '../approvals/catalog';
import { influencesGroup } from '../engine/evaluate';
import { ALL_GROUPS, GROUP_LABEL, REGULATIONS, groupOfCase } from '../engine/regulation';
import { changeOf } from '../updates/change-of';
import { changeText } from '../updates/describe';
import type { ComponentDef, RegulationName, TestGroup, VehicleCategory } from '../engine/types';
import { listed, withUnit } from './format';

export interface ApprovalView {
  id: string;
  name: string;
  regulation: RegulationName;
  category: VehicleCategory;
  /** The highest speed of the vehicle, km/h, where the tests depend on it. */
  maxDesignSpeed: number | null;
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

/** The tests a value or component matters to, in words. */
export function affectsWhat(all: readonly TestGroup[], { influences, regulations = [] }: Pick<ComponentDef, 'influences' | 'regulations'>): string {
  const groups = all.filter((g) => influencesGroup(influences, g));
  const tests = groups.length === all.length ? 'every braking test' : groups.length === 0 ? 'no braking test' : `${groups.map((g) => GROUP_LABEL[g]).join(' and ')} tests`;
  return regulations.length > 0 ? `${tests}; also serves ${listed(regulations)}` : tests;
}

export function toApprovalView(catalog: Catalog): ApprovalView {
  const { approval, baseline, parameters, components, runs } = catalog;
  const used = new Set(approval.cases.map(groupOfCase));
  const affects = (item: Pick<ComponentDef, 'influences' | 'regulations'>) => affectsWhat(REGULATIONS[approval.regulation].groups, item);
  return {
    id: approval.id,
    name: approval.name,
    regulation: approval.regulation,
    category: approval.cases[0]?.category ?? 'M1',
    maxDesignSpeed: approval.maxDesignSpeed ?? null,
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
        ? [{ key: p.key, label: p.label, unit: p.unit, approved, affects: affects(p), ...p.tryable }]
        : [];
    }),
    components: components.map((c) => ({ key: c.key, label: c.label, approved: baseline.components[c.key]!, affects: affects(c) })),
    others: parameters
      .filter((p) => !p.tryable)
      .map((p) => ({ label: p.label, approved: withUnit(baseline.parameters[p.key], p.unit), affects: affects(p) })),
  };
}

/** One line for each piece of software that is or was the approved one. */
export interface ApprovedHistoryRow {
  what: string;
  since: string | null;
  rxswin: string;
  build: string;
  changes: string[];
}

export function toApprovedHistory(catalog: Catalog, history: ApprovedSoftware[]): ApprovedHistoryRow[] {
  return history.map((h, i) => {
    const before = history[i - 1]?.build;
    const { parameters, components } = before ? changeOf({ baseline: before }, h.build) : { parameters: {}, components: {} };
    return {
      what: h.updateId ? `Extension ${h.reference}`.trim() : 'First approval',
      since: h.since,
      rxswin: h.rxswin,
      build: h.build.id,
      changes: before
        ? [
            ...Object.entries(parameters).map(([k, v]) => changeText(catalog, k, before.parameters[k] ?? null, v)),
            ...Object.entries(components).map(([k, v]) => changeText(catalog, k, before.components[k] ?? null, v)),
          ]
        : [],
    };
  });
}
