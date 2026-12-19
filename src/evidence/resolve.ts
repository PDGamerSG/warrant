// A reviewer's documented answer to a failed run. Resolutions are append-only:
// one per run, never edited, so the history the drawer shows is the history.

import { checkResults } from '../engine/evaluate';
import type { Resolution } from '../engine/types';
import type { Catalog } from '../approvals/catalog';
import { updateOfBuild, type EvidenceDeps } from './import';

export type ResolutionKind = Resolution['kind'];

export interface ResolveRequest {
  runId: string;
  kind: ResolutionKind;
  technicalServiceRef: string;
  note: string;
}

export type ResolveOutcome = { ok: true; resolution: Resolution } | { ok: false; error: string };

export async function recordResolution(deps: EvidenceDeps, catalog: Catalog, request: ResolveRequest): Promise<ResolveOutcome> {
  const { store } = deps;
  const approvalId = catalog.approval.id;
  // A failed run can also have come with the approval itself.
  const run = [...catalog.runs, ...(await store.listRuns(approvalId))].find((r) => r.id === request.runId);
  if (!run) return { ok: false, error: `${request.runId} is not a run of this approval.` };

  const testCase = catalog.approval.cases.find((c) => c.id === run.caseId);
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
  if (!(await store.insertResolution(approvalId, resolution, seq))) {
    return { ok: false, error: `${run.source.ref} already has a resolution. Resolutions cannot be changed.` };
  }
  const updateId = updateOfBuild(run.buildId);
  await store.audit(
    {
      actor: deps.actor,
      action: 'resolution-recorded',
      subject: run.id,
      ...(updateId && { updateId }),
      detail: { ref: run.source.ref, kind: request.kind, caseId: run.caseId },
    },
    deps.nowMs(),
  );
  return { ok: true, resolution };
}
