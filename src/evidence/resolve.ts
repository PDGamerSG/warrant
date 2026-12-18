// A reviewer's documented answer to a failed run. Resolutions are append-only:
// one per run, never edited, so the history the drawer shows is the history.

import { checkResults } from '../engine/evaluate';
import { MODELED_CASES } from '../engine/regulation';
import type { Resolution } from '../engine/types';
import type { EvidenceDeps } from './import';

export type ResolutionKind = Resolution['kind'];

export interface ResolveRequest {
  runId: string;
  kind: ResolutionKind;
  technicalServiceRef: string;
  note: string;
}

export type ResolveOutcome = { ok: true; resolution: Resolution } | { ok: false; error: string };

export async function recordResolution(deps: EvidenceDeps, request: ResolveRequest): Promise<ResolveOutcome> {
  const { store } = deps;
  const run = (await store.listRuns()).find((r) => r.id === request.runId);
  if (!run) return { ok: false, error: `${request.runId} is not an imported run.` };

  const testCase = MODELED_CASES.find((c) => c.id === run.caseId);
  if (!testCase || checkResults(run, testCase).every((c) => c.passed)) {
    return { ok: false, error: `${run.source.ref} passed every check; only a failed run needs a resolution.` };
  }

  const resolution: Resolution = {
    id: `res-${run.source.ref}`,
    evidenceId: run.id,
    kind: request.kind,
    technicalServiceRef: request.technicalServiceRef,
    note: request.note,
    reviewer: deps.actor,
    resolvedAt: new Date(deps.nowMs()).toISOString(),
  };
  const seq = await store.nextSeq('evidence');
  if (!(await store.insertResolution(resolution, seq))) {
    return { ok: false, error: `${run.source.ref} already has a resolution. Resolutions cannot be changed.` };
  }
  await store.audit(
    { actor: deps.actor, action: 'resolution-recorded', subject: run.id, detail: { kind: request.kind, caseId: run.caseId } },
    deps.nowMs(),
  );
  return { ok: true, resolution };
}
