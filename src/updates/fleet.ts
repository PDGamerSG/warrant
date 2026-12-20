// The same change on the other vehicles. Each approval is decided alone, with its own
// approved software, runs and assumptions; only the change is carried over. Nothing a
// vehicle lacks is skipped silently: it is named.

import type { Catalog } from '../approvals/catalog';
import { loadStoredEvidence } from '../approvals/load';
import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import type { BuildChange } from '../engine/revision';
import type { ParamValue } from '../engine/types';
import type { StoredRevision } from '../store/types';
import { visibleUpdates, type AccessDeps } from './access';
import { decideChange, trialView, type TrialView } from './trial';
import { openCatalogs } from './work-item';

export interface FleetRow {
  approvalId: string;
  approvalName: string;
  vehicle: string;
  /** Whether the change means anything there: it differs, it is already so, or nothing of it exists. */
  found: 'changes' | 'already-there' | 'not-there';
  /** Parts of the change this approval has no value or component for. */
  missing: string[];
  /** The change in this approval's own keys, ready to become an update. */
  edits: Record<string, ParamValue>;
  components: Record<string, string>;
  answer: Pick<TrialView, 'changes' | 'kept' | 'total' | 'runsNeeded' | 'onHold'> | null;
  /** The update of that approval with exactly this software, when there is one. */
  assessedAs: string | null;
}

interface Item {
  key: string;
  label: string;
}

/** The same item in another approval: by key, or else by its exact name. */
const counterpart = <T extends Item>(item: Item, among: readonly T[]): T | undefined =>
  among.find((x) => x.key === item.key) ?? among.find((x) => x.label.toLowerCase() === item.label.toLowerCase());

const sameValues = (a: Record<string, ParamValue>, b: Record<string, ParamValue>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => a[k] === b[k]);

/** What a stored revision changes in the approved software. */
export function changeOf({ baseline }: Pick<Catalog, 'baseline'>, revision: Pick<StoredRevision, 'parameters' | 'components'>): BuildChange {
  const differing = <T extends ParamValue>(now: Record<string, T>, approved: Record<string, T>) =>
    Object.fromEntries(Object.entries(now).filter(([k, v]) => approved[k] !== v));
  return { parameters: differing(revision.parameters, baseline.parameters), components: differing(revision.components, baseline.components) };
}

export async function fleetCheck(deps: AccessDeps, source: Catalog, change: BuildChange): Promise<FleetRow[]> {
  const updates = await visibleUpdates(deps, await deps.store.listUpdates());
  const others = (await openCatalogs(deps)).filter(
    // The bundled sample is nobody's vehicle until someone loads it.
    ({ approval: { id } }) => id !== source.approval.id && (id !== SAMPLE_APPROVAL_ID || updates.some((u) => u.approvalId === id)),
  );

  return Promise.all(
    others.map(async (catalog): Promise<FleetRow> => {
      const { approval, baseline } = catalog;
      const missing: string[] = [];
      const carry = <T extends ParamValue>(values: Record<string, T>, from: readonly Item[], to: readonly Item[], approved: Record<string, ParamValue>) =>
        Object.entries(values).flatMap(([key, value]) => {
          const item = from.find((x) => x.key === key) ?? { key, label: key };
          const there = counterpart(item, to);
          if (!there) missing.push(item.label);
          return there ? [{ key: there.key, value, differs: approved[there.key] !== value }] : [];
        });
      const values = carry(change.parameters, source.parameters, catalog.parameters, baseline.parameters);
      const parts = carry(change.components, source.components, catalog.components, baseline.components);
      const edits = Object.fromEntries(values.filter((v) => v.differs).map((v) => [v.key, v.value]));
      const components = Object.fromEntries(parts.filter((v) => v.differs).map((v) => [v.key, v.value]));
      const row = { approvalId: approval.id, approvalName: approval.name, vehicle: approval.vehicleVariant, missing, edits, components };
      if (Object.keys(edits).length + Object.keys(components).length === 0) {
        return { ...row, found: values.length + parts.length > 0 ? 'already-there' : 'not-there', answer: null, assessedAs: null };
      }

      const trial = decideChange(catalog, await loadStoredEvidence(deps.store, approval.id), { parameters: edits, components });
      const { changes, kept, total, runsNeeded, onHold } = trialView(trial);
      const wanted = trial.input.revision.toBuild;
      let assessedAs: string | null = null;
      for (const u of updates.filter((x) => x.approvalId === approval.id)) {
        const r = await deps.store.getRevision(u.id, u.currentRevision);
        if (r && sameValues(r.parameters, wanted.parameters) && sameValues(r.components, wanted.components)) assessedAs = u.id;
      }
      return { ...row, found: 'changes', answer: { changes, kept, total, runsNeeded, onHold }, assessedAs };
    }),
  );
}
