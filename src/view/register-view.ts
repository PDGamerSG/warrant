import type { Catalog } from '../approvals/catalog';
import { AUTHORITY_LABEL } from '../records/record-labels';
import { rxswinRegister, type RegisterEntry } from '../records/register';
import type { AssessmentRecord } from '../records/types';
import { visibleUpdates, type AccessDeps } from '../updates/access';
import { withUnit } from './format';

export interface RegisterRow {
  rxswin: string;
  /** "Approval", or the id of the assessment. */
  source: string;
  updateId: string | null;
  since: string | null;
  authority: string;
  build: string;
  /** Every component with its version, then the braking values. */
  software: string[];
  /** What differs from the approved software. */
  changed: string[];
  integrityReference: string | null;
  notes: string[];
}

/** The register of one approval, from the updates the viewer can open. */
export async function approvalRegister(deps: AccessDeps, catalog: Catalog): Promise<RegisterRow[]> {
  const updates = (await visibleUpdates(deps, await deps.store.listUpdates())).filter((u) => u.approvalId === catalog.approval.id);
  const latest = (await Promise.all(updates.map(async (u) => (await deps.store.listRecords(u.id)).at(-1)))).filter(
    (r): r is AssessmentRecord => r !== undefined,
  );
  const items = (of: Pick<RegisterEntry, 'parameters' | 'components'>) => [
    ...catalog.components.map((c) => ({ label: c.label, value: of.components[c.key] ?? '—' })),
    ...catalog.parameters.map((p) => ({ label: p.label, value: withUnit(of.parameters[p.key], p.unit) })),
  ];
  const approved = items(catalog.baseline);
  return rxswinRegister(catalog, latest).map((e) => ({
    rxswin: e.rxswin,
    source: e.source.kind === 'approval' ? 'Approval' : e.source.recordId,
    updateId: e.source.kind === 'approval' ? null : e.source.updateId,
    since: e.source.kind === 'approval' ? null : e.source.savedAt.slice(0, 10),
    authority: e.source.kind === 'approval' ? 'Approved' : AUTHORITY_LABEL[e.source.authority],
    build: e.build,
    software: items(e).map((i) => `${i.label} ${i.value}`),
    changed: items(e).flatMap((i, n) => (i.value === approved[n]!.value ? [] : [`${i.label} ${approved[n]!.value} to ${i.value}`])),
    integrityReference: e.integrityReference,
    notes: e.notes,
  }));
}
