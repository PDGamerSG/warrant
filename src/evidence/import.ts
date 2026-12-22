// The paste-results path: validated rows become stored runs. The run id comes from
// the lab reference, so pasting the same rows twice changes nothing.

import { latestToday, type Catalog } from '../approvals/catalog';
import { checkResults, insideConditions } from '../engine/evaluate';
import type { CheckId } from '../engine/types';
import { approvedSoftware } from '../approvals/approved';
import type { Store } from '../store/types';
import { parseRunRows } from './run-row';
import { softwareDoubts, type SoftwareDoubt } from './software-doubt';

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
  /** Driven outside the test conditions: kept as history, never counted. */
  setAside: boolean;
}

export type ImportOutcome =
  /** `alreadyThere` lists lab references Warrant holds already; those rows changed nothing. */
  { ok: true; imported: ImportedRun[]; alreadyThere: string[] }
  /** With `doubts` the rows are fine, but a person has to say that the software they name was on the car. */
  | { ok: false; errors: string[]; doubts?: SoftwareDoubt[] };

const AT_ONCE = 10;

/** Takes the catalog as it was set up. */
export async function importRuns(deps: EvidenceDeps, catalog: Catalog, text: string, { softwareConfirmed = false } = {}): Promise<ImportOutcome> {
  const { store } = deps;
  const approvalId = catalog.approval.id;
  const { cases } = catalog.approval;
  const builds = [...catalog.builds, ...(await store.listBuilds(approvalId))];
  const parsed = parseRunRows(text, { cases, builds, today: latestToday(deps.nowMs()) });
  if (!parsed.ok) return parsed;

  const bundled = new Set(catalog.runs.map((r) => r.source.ref));
  const imported: ImportedRun[] = [];
  const alreadyThere: string[] = [];
  const fresh = parsed.runs.filter((r) => !bundled.has(r.source.ref) || void alreadyThere.push(r.source.ref));
  const approved = (await approvedSoftware(store, catalog)).map((s) => s.build);
  const timed = fresh.some((r) => r.setup.brakeStartTtcS !== undefined || r.setup.warningTtcS !== undefined);
  const held = timed ? [...catalog.runs, ...(await store.listRuns(approvalId))] : [];
  const doubts = fresh.flatMap((r) => softwareDoubts(r, cases.find((c) => c.id === r.caseId)!, catalog.parameters, approved, held));
  if (doubts.length > 0 && !softwareConfirmed) return { ok: false, errors: [], doubts };
  const doubted = new Set(doubts.map((d) => d.ref));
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
      const testCase = cases.find((c) => c.id === run.caseId)!;
      const failedChecks = checkResults(run, testCase)
        .filter((c) => !c.passed)
        .map((c) => c.check);
      imported.push({ id: run.id, caseId: run.caseId, buildId: run.buildId, ref, failedChecks, setAside: !insideConditions(run, testCase) });
    }
  }

  for (const owner of new Set(imported.map((r) => updateOfBuild(r.buildId)))) {
    const runs = imported.filter((r) => updateOfBuild(r.buildId) === owner);
    const confirmed = runs.map((r) => r.ref).filter((ref) => doubted.has(ref));
    await store.audit(
      {
        actor: deps.actor,
        action: 'results-added',
        subject: owner ?? approvalId,
        ...(owner && { updateId: owner }),
        detail: { runs: runs.map(({ ref, caseId, failedChecks }) => ({ ref, caseId, failedChecks })), ...(confirmed.length > 0 && { softwareConfirmed: confirmed }) },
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
