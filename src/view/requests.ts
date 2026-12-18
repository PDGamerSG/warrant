// Validates save and confirm requests from the UI before they reach storage or Jira.

import { MODELED_CASES } from '../engine/regulation';
import { AUTHORITY_STATUSES, type AssessmentAnswers } from '../records/types';
import { BASELINE } from '../sample/aeb-sample';
import type { NewUpdate } from '../updates/create';
import { isUpdateId, parseEdits, parsePreviewRequest } from './edits';

const isPositiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

export type SaveRequestResult =
  | { ok: true; updateId: string; baseRevision: number; edits: Record<string, number> }
  | { ok: false; error: string };

export function parseSaveRequest(payload: unknown): SaveRequestResult {
  const preview = parsePreviewRequest(payload);
  if (!preview.ok) return preview;
  const { baseRevision } = (payload ?? {}) as { baseRevision?: unknown };
  if (!isPositiveInt(baseRevision)) return { ok: false, error: 'The revision being edited is missing. Reload the page.' };
  if (Object.keys(preview.edits).length === 0) return { ok: false, error: 'Change a value before saving a revision.' };
  return { ok: true, updateId: preview.updateId, baseRevision, edits: preview.edits };
}

export type ConfirmRequestResult =
  | { ok: true; updateId: string; revision: number; caseIds: string[] }
  | { ok: false; error: string };

export function parseConfirmRequest(payload: unknown): ConfirmRequestResult {
  const body = (payload ?? {}) as { updateId?: unknown; revision?: unknown; caseIds?: unknown };
  if (!isUpdateId(body.updateId)) return { ok: false, error: 'Unknown update. Reload the page.' };
  if (!isPositiveInt(body.revision)) return { ok: false, error: 'The revision being confirmed is missing. Reload the page.' };
  const raw = Array.isArray(body.caseIds) ? body.caseIds : [];
  const known = new Set(MODELED_CASES.map((c) => c.id));
  const caseIds: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string' || !known.has(id)) return { ok: false, error: `Unknown case ${String(id)}.` };
    if (!caseIds.includes(id)) caseIds.push(id);
  }
  if (caseIds.length === 0) return { ok: false, error: 'Select at least one case.' };
  return { ok: true, updateId: body.updateId, revision: body.revision, caseIds };
}

const knownUpdate = (v: unknown) => (isUpdateId(v) ? v : undefined);

export type ImportRequestResult = { ok: true; updateId: string; text: string } | { ok: false; error: string };

export function parseImportRequest(payload: unknown): ImportRequestResult {
  const { text, updateId } = (payload ?? {}) as { text?: unknown; updateId?: unknown };
  const id = knownUpdate(updateId);
  if (!id) return { ok: false, error: 'The update being reviewed is missing. Reload the page.' };
  if (typeof text !== 'string' || text.trim() === '') return { ok: false, error: 'Paste a result row.' };
  if (text.length > 4000) return { ok: false, error: 'That is too long for one result row.' };
  return { ok: true, updateId: id, text };
}

const RESOLUTION_KINDS = ['setup-fault', 'accepted-explanation'] as const;
const RUN_ID = /^run-[A-Za-z0-9][A-Za-z0-9._-]{2,59}$/;

export type ResolveRequestResult =
  | { ok: true; updateId: string; runId: string; kind: (typeof RESOLUTION_KINDS)[number]; technicalServiceRef: string; note: string }
  | { ok: false; error: string };

export function parseResolveRequest(payload: unknown): ResolveRequestResult {
  const body = (payload ?? {}) as Record<'updateId' | 'runId' | 'kind' | 'technicalServiceRef' | 'note', unknown>;
  const updateId = knownUpdate(body.updateId);
  if (!updateId) return { ok: false, error: 'The update being reviewed is missing. Reload the page.' };
  if (typeof body.runId !== 'string' || !RUN_ID.test(body.runId)) return { ok: false, error: 'Unknown run.' };
  const kind = RESOLUTION_KINDS.find((k) => k === body.kind);
  if (!kind) return { ok: false, error: 'Choose what kind of resolution this is.' };
  const technicalServiceRef = typeof body.technicalServiceRef === 'string' ? body.technicalServiceRef.trim().slice(0, 200) : '';
  if (technicalServiceRef.length < 3) return { ok: false, error: "Give the Technical Service's reference for the cause." };
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (note.length < 10) return { ok: false, error: 'Describe the root cause in at least 10 characters.' };
  if (note.length > 1000) return { ok: false, error: 'Keep the note to 1000 characters.' };
  return { ok: true, updateId, runId: body.runId, kind, technicalServiceRef, note };
}

export type AssessmentRequestResult =
  | { ok: true; updateId: string; revision: number; evidence: number; answers: AssessmentAnswers }
  | { ok: false; error: string };

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function parseAssessmentRequest(payload: unknown): AssessmentRequestResult {
  const body = (payload ?? {}) as { updateId?: unknown; revision?: unknown; evidence?: unknown; answers?: unknown };
  if (!isUpdateId(body.updateId)) return { ok: false, error: 'Unknown update. Reload the page.' };
  const evidence = body.evidence;
  if (!isPositiveInt(body.revision) || typeof evidence !== 'number' || !Number.isInteger(evidence) || evidence < 0) {
    return { ok: false, error: 'The version being assessed is missing. Reload the page.' };
  }

  const a = (body.answers ?? {}) as Record<keyof AssessmentAnswers, unknown>;
  const otherSystems = text(a.otherSystems, 2000);
  if (otherSystems.length < 10) return { ok: false, error: 'Say what else you considered outside the modeled cases.' };
  const yesNo = (v: unknown): v is 'yes' | 'no' => v === 'yes' || v === 'no';
  if (!yesNo(a.changesFunctions)) return { ok: false, error: 'Say whether the update adds or alters a function.' };
  if (!yesNo(a.changesApprovalParameter)) return { ok: false, error: 'Say whether an approval parameter changes.' };
  if (!yesNo(a.changesInformationPackage)) return { ok: false, error: 'Say whether the information package has to change.' };
  const rxswinAfter = text(a.rxswinAfter, 128);
  if (!rxswinAfter) return { ok: false, error: 'Give the RXSWIN of the updated software. Repeat the current one if it stays.' };
  if (a.affectsType !== 'yes' && a.affectsType !== 'no') {
    return { ok: false, error: 'Say whether the change affects the approved type.' };
  }
  if (a.approvalSought !== 'yes' && a.approvalSought !== 'no') return { ok: false, error: 'Say whether approval was sought.' };
  const rationale = text(a.rationale, 2000);
  if (rationale.length < 10) return { ok: false, error: 'Give the reason in at least 10 characters.' };
  const authorityStatus = AUTHORITY_STATUSES.find((s) => s === a.authorityStatus);
  if (!authorityStatus) return { ok: false, error: 'Choose the authority status.' };
  const authorityReference = text(a.authorityReference, 200);
  const answered = authorityStatus !== 'not-notified' && authorityStatus !== 'notified-pending';
  if (answered && !authorityReference) return { ok: false, error: "Give the reference of the authority's answer." };

  return {
    ok: true,
    updateId: body.updateId,
    revision: body.revision,
    evidence,
    answers: {
      otherSystems,
      changesFunctions: a.changesFunctions,
      changesApprovalParameter: a.changesApprovalParameter,
      changesInformationPackage: a.changesInformationPackage,
      rxswinAfter,
      affectsType: a.affectsType,
      approvalSought: a.approvalSought,
      rationale,
      authorityStatus,
      authorityReference,
    },
  };
}

export type NewUpdateResult = ({ ok: true } & NewUpdate) | { ok: false; error: string };

const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;

export function parseNewUpdateRequest(payload: unknown): NewUpdateResult {
  const body = (payload ?? {}) as Record<'title' | 'edits' | 'controllerVersion' | 'retryOf', unknown>;
  const title = text(body.title, 200);
  if (title.length < 5 || title.length > 120) return { ok: false, error: 'Give the update a title of 5 to 120 characters.' };
  const parsed = parseEdits(body.edits);
  if (!parsed.ok) return parsed;
  const version = text(body.controllerVersion, 20);
  if (version && !VERSION.test(version)) return { ok: false, error: 'Write the controller version like 4.2.0.' };

  const edits = Object.fromEntries(Object.entries(parsed.edits).filter(([k, v]) => BASELINE.parameters[k] !== v));
  const controllerVersion = version && version !== BASELINE.components['aeb-ctrl'] ? version : null;
  if (Object.keys(edits).length === 0 && !controllerVersion) {
    return { ok: false, error: 'Change at least one value from the approved software.' };
  }
  return { ok: true, title, edits, controllerVersion, retryOf: isUpdateId(body.retryOf) ? body.retryOf : null };
}
