// Saves the manufacturer's assessment. The record freezes the evidence answer
// with a digest, and is stored only if the update revision and the evidence are
// still the ones the reviewer looked at.

import { createHash } from 'node:crypto';
import type { EvaluateInput } from '../engine/evaluate';
import type { UpdateResult } from '../engine/types';
import type { Store } from '../store/types';
import { loadReview } from '../updates/review';
import type { AssessmentAnswers, AssessmentRecord, EvidenceSnapshot } from './types';

export type { AssessmentAnswers } from './types';

/** JSON with sorted keys, so equal content always gives equal text. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export const digestOf = (value: unknown): string => createHash('sha256').update(canonicalJson(value)).digest('hex');

export function toSnapshot(result: UpdateResult, input: EvaluateInput): EvidenceSnapshot {
  const { approval, evidence } = input;
  const { fromBuild, toBuild } = input.revision;
  const sources = new Map([...evidence.runs, ...evidence.reports].map((e) => [e.id, e]));
  const assumptions = new Map(evidence.assumptions.map((a) => [a.id, a]));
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
      revision: result.revision,
      fromBuildId: fromBuild.id,
      toBuildId: toBuild.id,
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
        reason: c.reason ?? null,
        cited: c.citedEvidence.flatMap((id) => {
          const s = sources.get(id);
          return s ? [{ id, ref: s.source.ref, buildId: s.buildId, date: s.date }] : [];
        }),
        assumption: a ? { id: a.id, parameter: a.parameter, lo: a.lo, hi: a.hi } : null,
      };
    }),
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
  answers: AssessmentAnswers;
}

export type AssessOutcome =
  | { ok: true; record: AssessmentRecord }
  | { ok: false; error: string; stale?: boolean };

export async function saveAssessment(deps: AssessDeps, request: AssessRequest): Promise<AssessOutcome> {
  const { store } = deps;
  const review = await loadReview(store, request.updateId);
  if (!review) return { ok: false, error: `${request.updateId} is not loaded. Load the sample first.` };

  const stale: AssessOutcome = {
    ok: false,
    stale: true,
    error: `${request.updateId} or its evidence changed since you opened it. Reload, check the cases and assess again.`,
  };
  const { vector } = review;
  if (vector.revision !== request.revision || vector.evidence !== request.evidence) return stale;

  const records = await store.listRecords(request.updateId);
  const snapshot = toSnapshot(review.result, review.input);
  const record: AssessmentRecord = {
    id: `${request.updateId}-A${records.length + 1}`,
    updateId: request.updateId,
    revision: vector.revision,
    vector,
    digest: digestOf(snapshot),
    snapshot,
    answers: request.answers,
    reviewer: deps.actor,
    savedAt: new Date(Math.floor(deps.nowMs() / 1000) * 1000).toISOString(),
    supersedesId: records[records.length - 1]?.id ?? null,
  };
  if (!(await store.insertRecord(record))) return stale;
  await store.audit(
    { actor: deps.actor, action: 'assessment-saved', subject: record.id, detail: { revision: record.revision, digest: record.digest } },
    deps.nowMs(),
  );
  return { ok: true, record };
}
