// The paste-results path: validated rows become stored runs. The run id comes from
// the lab reference, so pasting the same rows twice changes nothing.

import { today, type Catalog } from '../approvals/catalog';
import { checkResults } from '../engine/evaluate';
import type { CheckId } from '../engine/types';
import type { Store } from '../store/types';
import { parseRunRows } from './run-row';

export interface EvidenceDeps {
  store: Store;
  nowMs: () => number;
  actor: string;
}

export interface ImportedRun {
  id: string;
  caseId: string;
  buildId: string;
  ref: string;
  failedChecks: CheckId[];
}

export type ImportOutcome =
  /** `alreadyThere` lists lab references Warrant holds already; those rows changed nothing. */
  { ok: true; imported: ImportedRun[]; alreadyThere: string[] } | { ok: false; errors: string[] };

const AT_ONCE = 10;

export async function importRuns(deps: EvidenceDeps, catalog: Catalog, text: string): Promise<ImportOutcome> {
  const { store } = deps;
  const approvalId = catalog.approval.id;
  const { cases } = catalog.approval;
  const builds = [...catalog.builds, ...(await store.listBuilds(approvalId))];
  const parsed = parseRunRows(text, { cases, builds, today: today(deps.nowMs()) });
  if (!parsed.ok) return parsed;

  const bundled = new Set(catalog.runs.map((r) => r.source.ref));
  const imported: ImportedRun[] = [];
  const alreadyThere: string[] = [];
  const fresh = parsed.runs.filter((r) => !bundled.has(r.source.ref) || void alreadyThere.push(r.source.ref));
  // Numbers are taken in one block, so the rows keep their order however they are written.
  const first = fresh.length > 0 ? (await store.nextSeq('evidence', fresh.length)) - fresh.length + 1 : 0;
  for (let i = 0; i < fresh.length; i += AT_ONCE) {
    const batch = fresh.slice(i, i + AT_ONCE);
    const added = await Promise.all(batch.map((run, j) => store.insertRun(approvalId, run, first + i + j, deps.nowMs())));
    for (const [j, run] of batch.entries()) {
      const { ref } = run.source;
      if (!added[j]) {
        alreadyThere.push(ref);
        continue;
      }
      const failedChecks = checkResults(run, cases.find((c) => c.id === run.caseId)!)
        .filter((c) => !c.passed)
        .map((c) => c.check);
      imported.push({ id: run.id, caseId: run.caseId, buildId: run.buildId, ref, failedChecks });
    }
  }

  for (const owner of new Set(imported.map((r) => updateOfBuild(r.buildId)))) {
    const runs = imported.filter((r) => updateOfBuild(r.buildId) === owner);
    await store.audit(
      {
        actor: deps.actor,
        action: 'results-added',
        subject: owner ?? approvalId,
        ...(owner && { updateId: owner }),
        detail: { runs: runs.map(({ ref, caseId, failedChecks }) => ({ ref, caseId, failedChecks })) },
      },
      deps.nowMs(),
    );
  }
  return { ok: true, imported, alreadyThere };
}

/** The update a saved build belongs to (`U-102-b1003` is U-102's), or null for the approved builds. */
export function updateOfBuild(buildId: string): string | null {
  return /^(U-\d{3,5})-b\d+$/.exec(buildId)?.[1] ?? null;
}
