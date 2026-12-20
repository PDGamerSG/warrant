// Which software is the approved one now. It starts with the software the approval was
// granted on. Each update whose newest assessment says that the authority granted an
// extension comes after it. Nothing extra is stored: correcting the assessment corrects
// this too. Runs are still compared with the software they were driven on, so a chain of
// small extensions never adds up to a change nobody tested.

import type { Build } from '../engine/types';
import { isIntact } from '../records/seal';
import type { Store } from '../store/types';
import type { Catalog } from './catalog';

export interface ApprovedSoftware {
  build: Build;
  rxswin: string;
  /** Null for the approval itself. */
  updateId: string | null;
  /** The authority's reference for the extension. */
  reference: string | null;
  /** The day of the assessment that records it. */
  since: string | null;
}

/** Oldest first. Takes the catalog as it was set up. */
export async function approvedSoftware(store: Store, catalog: Catalog): Promise<ApprovedSoftware[]> {
  const { approval, baseline } = catalog;
  const first: ApprovedSoftware = { build: baseline, rxswin: approval.rxswin, updateId: null, reference: null, since: null };
  const granted = (await store.listLatestRecords(approval.id)).filter((r) => r.answers.authorityStatus === 'extension-granted' && isIntact(r));
  if (granted.length === 0) return [first];
  const builds = new Map((await store.listBuilds(approval.id)).map((b) => [b.id, b]));
  return [
    first,
    ...granted
      .sort((a, b) => a.savedAt.localeCompare(b.savedAt) || a.id.localeCompare(b.id))
      .flatMap((r): ApprovedSoftware[] => {
        const build = builds.get(r.snapshot.update.toBuildId);
        const rxswin = r.answers.rxswinAfter;
        return build
          ? [{ build: { ...build, rxswin }, rxswin, updateId: r.updateId, reference: r.answers.authorityReference, since: r.savedAt.slice(0, 10) }]
          : [];
      }),
  ];
}

/** The catalog as seen from one piece of approved software. */
export function startingFrom(catalog: Catalog, build: Build, rxswin: string): Catalog {
  return build.id === catalog.baseline.id ? catalog : { ...catalog, approval: { ...catalog.approval, rxswin }, baseline: { ...build, rxswin } };
}
