// The paste-a-result path: one validated row becomes one stored run. The run id
// comes from the lab reference, so pasting the same row twice changes nothing.

import { checkResults } from '../engine/evaluate';
import { MODELED_CASES } from '../engine/regulation';
import type { CheckId } from '../engine/types';
import { SAMPLE_BUILDS, SAMPLE_RUNS } from '../sample/aeb-sample';
import type { Store } from '../store/types';
import { parseRunRow } from './run-row';

export interface EvidenceDeps {
  store: Store;
  nowMs: () => number;
  actor: string;
}

export type ImportOutcome =
  | { ok: true; run: { id: string; caseId: string; buildId: string; ref: string }; failedChecks: CheckId[] }
  | { ok: false; errors: string[]; duplicate?: boolean };

const today = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function importRun(deps: EvidenceDeps, text: string): Promise<ImportOutcome> {
  const { store } = deps;
  const builds = [...SAMPLE_BUILDS, ...(await store.listBuilds())];
  const parsed = parseRunRow(text, { builds, today: today(deps.nowMs()) });
  if (!parsed.ok) return parsed;

  const { run } = parsed;
  const duplicate: ImportOutcome = {
    ok: false,
    duplicate: true,
    errors: [`${run.source.ref} is already imported. Nothing changed.`],
  };
  if (SAMPLE_RUNS.some((r) => r.source.ref === run.source.ref)) return duplicate;

  const seq = await store.nextSeq('evidence');
  if (!(await store.insertRun(run, seq, deps.nowMs()))) return duplicate;

  const testCase = MODELED_CASES.find((c) => c.id === run.caseId)!;
  const failedChecks = checkResults(run, testCase)
    .filter((c) => !c.passed)
    .map((c) => c.check);
  await store.audit(
    { actor: deps.actor, action: 'run-imported', subject: run.id, detail: { caseId: run.caseId, buildId: run.buildId, failedChecks } },
    deps.nowMs(),
  );
  return {
    ok: true,
    run: { id: run.id, caseId: run.caseId, buildId: run.buildId, ref: run.source.ref },
    failedChecks,
  };
}
