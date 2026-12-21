// The same change on the other vehicles. Each approval is decided alone, with its own
// approved software, runs and assumptions; only the change is carried over. Nothing a
// vehicle lacks is skipped silently: it is named.

import type { Catalog } from '../approvals/catalog';
import { loadStoredEvidence } from '../approvals/load';
import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import type { BuildChange } from '../engine/revision';
import type { ParamValue } from '../engine/types';
import { updateOfBuild } from '../evidence/import';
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
      // A value is tuned for its kind of vehicle: 1.5 s says nothing about a car when it was meant for a truck.
      const sameKind = approval.regulation === source.approval.regulation;
      const values = sameKind ? carry(change.parameters, source.parameters, catalog.parameters, baseline.parameters) : [];
      const parts = carry(change.components, source.components, catalog.components, baseline.components);
      const edits = Object.fromEntries(values.filter((v) => v.differs).map((v) => [v.key, v.value]));
      const components = Object.fromEntries(parts.filter((v) => v.differs).map((v) => [v.key, v.value]));
      const row = { approvalId: approval.id, approvalName: approval.name, vehicle: approval.vehicleVariant, missing, edits, components };
      if (Object.keys(edits).length + Object.keys(components).length === 0) {
        return { ...row, found: values.length + parts.length > 0 ? 'already-there' : 'not-there', answer: null, assessedAs: null };
      }

      const stored = await loadStoredEvidence(deps.store, approval.id);
      const trial = decideChange(catalog, stored, { parameters: edits, components });
      const { changes, kept, total, runsNeeded, onHold } = trialView(trial);
      const wanted = trial.input.revision.toBuild;
      // Every revision's build is read already, so only an update that ever had this software is looked at again.
      const same = stored.builds.filter((b) => sameValues(b.parameters, wanted.parameters) && sameValues(b.components, wanted.components));
      const owners = new Set(same.map((b) => updateOfBuild(b.id)));
      const having = updates.filter((u) => u.approvalId === approval.id && owners.has(u.id)).map((u) => u.id);
      const now = having.length > 0 ? await deps.store.listCurrentRevisions(having) : [];
      const assessed = new Set(now.filter((r) => same.some((b) => b.id === r.buildId)).map((r) => r.updateId));
      const assessedAs = having.filter((id) => assessed.has(id)).at(-1) ?? null;
      return { ...row, found: 'changes', answer: { changes, kept, total, runsNeeded, onHold }, assessedAs };
    }),
  );
}
