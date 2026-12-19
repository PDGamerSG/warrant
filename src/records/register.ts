// The register UN R156 7.1.2.3 asks for: for every RXSWIN, the software behind it
// before and after each update, with a reference to its integrity data. It is read from
// the approval and from the saved assessments, so it cannot say anything they do not.

import type { Catalog } from '../approvals/catalog';
import type { ParamValue } from '../engine/types';
import type { AssessmentRecord, AuthorityStatus } from './types';

export interface RegisterEntry {
  rxswin: string;
  /** The approval, or the assessment that names this RXSWIN for the updated software. */
  source: { kind: 'approval' } | { kind: 'assessment'; recordId: string; updateId: string; savedAt: string; authority: AuthorityStatus };
  build: string;
  parameters: Record<string, ParamValue>;
  components: Record<string, string>;
  integrityReference: string | null;
  /** Where the register contradicts R156. */
  notes: string[];
}

const same = (a: object, b: object) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const sameSoftware = (a: RegisterEntry, b: RegisterEntry) => same(a.parameters, b.parameters) && same(a.components, b.components);

/** An extension or a new approval needs an updated RXSWIN (R156 7.2.1.2.1). */
export const rxswinMustChange = (before: string, after: string, authority: AuthorityStatus): boolean =>
  authority === 'extension-granted' && before !== '' && before === after;

/** `latest` holds the newest assessment of each update of the approval. */
export function rxswinRegister(catalog: Catalog, latest: AssessmentRecord[]): RegisterEntry[] {
  const { approval, baseline } = catalog;
  const approved: RegisterEntry = {
    rxswin: approval.rxswin,
    source: { kind: 'approval' },
    build: baseline.id,
    parameters: baseline.parameters,
    components: baseline.components,
    integrityReference: null,
    notes: [],
  };
  const entries = [
    approved,
    ...[...latest]
      .sort((a, b) => a.savedAt.localeCompare(b.savedAt) || a.id.localeCompare(b.id))
      .map((r): RegisterEntry => ({
        rxswin: r.answers.rxswinAfter,
        source: { kind: 'assessment', recordId: r.id, updateId: r.updateId, savedAt: r.savedAt, authority: r.answers.authorityStatus },
        build: r.snapshot.update.toBuildId,
        parameters: r.snapshot.update.after.parameters,
        components: r.snapshot.update.after.components,
        integrityReference: r.answers.integrityReference ?? null,
        notes: rxswinMustChange(approval.rxswin, r.answers.rxswinAfter, r.answers.authorityStatus)
          ? ['An extension was granted, so the RXSWIN has to change (R156 7.2.1.2.1).']
          : [],
      })),
  ];
  return entries.map((e, i) => {
    // Updates that keep the approved RXSWIN are normal; a new RXSWIN names one software only.
    const twin = e.rxswin === approval.rxswin ? undefined : entries.slice(0, i).find((x) => x.rxswin === e.rxswin && !sameSoftware(x, e));
    if (!twin || twin.source.kind !== 'assessment') return e;
    return { ...e, notes: [...e.notes, `${twin.source.recordId} gives the same RXSWIN to other software; each has to be unique (R156 7.2.1.2.1).`] };
  });
}
