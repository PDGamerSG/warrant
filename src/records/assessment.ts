// Saves the manufacturer's assessment. A digest covers the whole record, and it is stored only if the update revision and the evidence are
// still the ones the reviewer looked at.

import type { EvaluateInput } from '../engine/evaluate';
import type { UpdateResult } from '../engine/types';
import type { Store } from '../store/types';
import { loadReview } from '../updates/review';
import { digestOf } from './digest';
import type { AssessmentAnswers, AssessmentRecord, EvidenceSnapshot } from './types';

export type { AssessmentAnswers } from './types';

type Sealed = Omit<AssessmentRecord, 'digest' | 'resealed'>;

/** The part of a record its digest covers: all of it but the digest and the note about a renewed one. */
export const sealed = ({ digest: _digest, resealed: _resealed, ...rest }: AssessmentRecord): Sealed => rest;

export const isIntact = (record: AssessmentRecord): boolean => digestOf(sealed(record)) === record.digest;

export function toSnapshot(result: UpdateResult, input: EvaluateInput, purpose: string): EvidenceSnapshot {
  const { approval, evidence } = input;
  const { fromBuild, toBuild } = input.revision;
  const sources = new Map([...evidence.runs, ...evidence.reports].map((e) => [e.id, e]));
  const assumptions = new Map(evidence.assumptions.map((a) => [a.id, a]));
  const resolutions = new Map(evidence.resolutions.map((r) => [r.evidenceId, r]));
  return {
    approval: {
      id: approval.id,
      regulation: approval.regulation,
      series: approval.series,
      supplement: approval.supplement,
      sourceRef: approval.sourceRef,
      vehicleVariant: approval.vehicleVariant,
      testPlanRevision: approval.testPlanRevision,
      rxswin: approval.rxswin,
    },
    update: {
      id: result.updateId,
      purpose,
      revision: result.revision,
      fromBuildId: fromBuild.id,
      toBuildId: toBuild.id,
      before: { parameters: fromBuild.parameters, components: fromBuild.components },
      after: { parameters: toBuild.parameters, components: toBuild.components },
      changes: [
        ...result.changedParameters.map((key) => ({
          key,
          from: fromBuild.parameters[key] ?? null,
          to: toBuild.parameters[key] ?? null,
        })),
        ...result.changedComponents.map((key) => ({
          key,
          from: fromBuild.components[key] ?? null,
          to: toBuild.components[key] ?? null,
        })),
      ],
    },
    cases: result.cases.map((c) => {
      const a = c.assumptionId ? assumptions.get(c.assumptionId) : undefined;
      return {
        caseId: c.caseId,
        state: c.state,
        reason: c.reason ?? c.holdReason ?? null,
        runsNeeded: c.runsNeeded,
        cited: c.citedEvidence.flatMap((id) => {
          const s = sources.get(id);
          return s ? [{ id, ref: s.source.ref, buildId: s.buildId, date: s.date }] : [];
        }),
        failures: c.considered
          .filter((e) => !e.passed)
          .map((e) => {
            const r = resolutions.get(e.id);
            return {
              id: e.id,
              ref: sources.get(e.id)?.source.ref ?? e.id,
              resolution: r
                ? { kind: r.kind, technicalServiceRef: r.technicalServiceRef, note: r.note, reviewer: r.reviewer }
                : null,
            };
          }),
        assumption: a
          ? { id: a.id, parameter: a.parameter, lo: a.lo, hi: a.hi, basis: a.basis, reviewer: a.reviewer, approvedAt: a.approvedAt }
          : null,
      };
    }),
    runCounts: result.runCounts,
  };
}

export interface AssessDeps {
  store: Store;
  nowMs: () => number;
  actor: string;
}

export interface AssessRequest {
  updateId: string;
  /** The revision and evidence version the reviewer was looking at. */
  revision: number;
  evidence: number;
  /** Version of the assumptions on the page. */
  assumptions: string;
  answers: AssessmentAnswers;
}

export type AssessOutcome =
  | { ok: true; record: AssessmentRecord }
  | { ok: false; error: string; stale?: boolean };

export async function saveAssessment(deps: AssessDeps, request: AssessRequest): Promise<AssessOutcome> {
  const { store } = deps;
  const review = await loadReview(store, request.updateId);
  if (!review) return { ok: false, error: `${request.updateId} is not loaded.` };

  const stale: AssessOutcome = {
    ok: false,
    stale: true,
    error: `${request.updateId} or its evidence changed since you opened it. Reload, check the cases and assess again.`,
  };
  const { vector } = review;
  if (vector.revision !== request.revision || vector.evidence !== request.evidence || vector.assumptions !== request.assumptions) return stale;

  const records = await store.listRecords(request.updateId);
  const content: Sealed = {
    id: `${request.updateId}-A${records.length + 1}`,
    updateId: request.updateId,
    revision: vector.revision,
    vector,
    snapshot: toSnapshot(review.result, review.input, review.update.summary),
    answers: request.answers,
    reviewer: deps.actor,
    savedAt: new Date(Math.floor(deps.nowMs() / 1000) * 1000).toISOString(),
    supersedesId: records[records.length - 1]?.id ?? null,
  };
  const record: AssessmentRecord = { ...content, digest: digestOf(content) };
  const changes = review.stored.assumptions.length + review.stored.withdrawals.length;
  if (!(await store.insertRecord(record, review.update.approvalId, changes))) return stale;
  await store.audit(
    { actor: deps.actor, action: 'assessment-saved', subject: record.id, updateId: request.updateId, detail: { revision: record.revision, digest: record.digest } },
    deps.nowMs(),
  );
  return { ok: true, record };
}
