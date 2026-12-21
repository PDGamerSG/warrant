// The second signature on an assessment. Whoever saves one has often accepted its
// assumptions too, so someone else has to agree with it, or say what is wrong. A signature
// belongs to one assessment and its digest, and is never changed or taken back.

import type { Store } from '../store/types';
import { loadReview } from '../updates/review';
import { toRecordViews } from './record-view';
import type { Signature } from './types';

export interface SignDeps {
  store: Store;
  nowMs: () => number;
  actor: string;
}

export interface SignRequest {
  updateId: string;
  recordId: string;
  /** The digest of the assessment the person was looking at. */
  digest: string;
  decision: Signature['decision'];
  note: string;
}

export type SignOutcome = { ok: true } | { ok: false; error: string };

export async function signAssessment(deps: SignDeps, request: SignRequest): Promise<SignOutcome> {
  const { store, actor } = deps;
  const { updateId, recordId } = request;
  const review = await loadReview(store, updateId);
  const [records, signatures] = await Promise.all([store.listRecords(updateId), store.listSignatures(updateId)]);
  const latest = records.at(-1);
  if (!review || !latest || !records.some((r) => r.id === recordId)) return { ok: false, error: `${recordId} is not an assessment of ${updateId}.` };
  if (latest.id !== recordId) return { ok: false, error: `${latest.id} replaced ${recordId}. Read and sign that one.` };
  if (signatures.some((s) => s.recordId === recordId)) return { ok: false, error: `${recordId} is signed already.` };
  if (actor === 'unknown') return { ok: false, error: 'Jira did not say who you are, so nothing was signed.' };
  if (actor === latest.reviewer) return { ok: false, error: `You saved ${recordId} yourself. Someone else has to sign it.` };

  const [view] = toRecordViews(records, review, signatures);
  if (request.digest !== latest.digest || !view!.digestVerified || view!.status !== 'current') {
    return { ok: false, error: `${recordId} is not what you were looking at, or it is out of date. Reload and read it again.` };
  }
  const note = request.note.trim().slice(0, 1000);
  if (request.decision === 'objected' && note.length < 10) return { ok: false, error: 'Say in at least 10 characters what is wrong with it.' };

  const signature: Signature = {
    recordId,
    updateId,
    digest: latest.digest,
    decision: request.decision,
    note,
    reviewer: actor,
    signedAt: new Date(Math.floor(deps.nowMs() / 1000) * 1000).toISOString(),
  };
  if (!(await store.insertSignature(signature))) return { ok: false, error: `${recordId} is signed already.` };
  await store.audit({ actor, action: 'assessment-signed', subject: recordId, updateId, detail: { decision: request.decision } }, deps.nowMs());
  return { ok: true };
}
