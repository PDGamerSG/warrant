// Validates save and confirm requests from the UI before they reach storage or Jira.

import { changeText } from '../updates/describe';
import { ALL_CASES } from '../engine/regulation';
import { AUTHORITY_STATUSES, CHECK_STATUSES, type AssessmentAnswers, type OutsideCheck } from '../records/types';
import type { NewUpdate } from '../updates/create';
import type { NewAssumption } from '../approvals/assumptions';
import type { Catalog } from '../approvals/catalog';
import { VERSION } from '../approvals/setup';
import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import { isRealDate } from '../evidence/table';
import { isUpdateId, parseEdits } from './edits';

const isPositiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

type Parsed<T> = ({ ok: true } & T) | { ok: false; error: string };

const UNKNOWN_UPDATE = { ok: false, error: 'Unknown update. Reload the page.' } as const;

/** The proposed values as sent. They are checked once the approval is known. */
const rawEdits = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

export function parseReviewRequest(payload: unknown): Parsed<{ updateId: string }> {
  const { updateId } = (payload ?? {}) as { updateId?: unknown };
  return isUpdateId(updateId) ? { ok: true, updateId } : UNKNOWN_UPDATE;
}

export function parseSaveRequest(payload: unknown): Parsed<{ updateId: string; baseRevision: number; edits: Record<string, unknown> }> {
  const body = (payload ?? {}) as { updateId?: unknown; baseRevision?: unknown; edits?: unknown };
  if (!isUpdateId(body.updateId)) return UNKNOWN_UPDATE;
  if (!isPositiveInt(body.baseRevision)) return { ok: false, error: 'The revision being edited is missing. Reload the page.' };
  const edits = rawEdits(body.edits);
  if (Object.keys(edits).length === 0) return { ok: false, error: 'Change a value before saving a revision.' };
  return { ok: true, updateId: body.updateId, baseRevision: body.baseRevision, edits };
}

export type ConfirmRequestResult =
  | { ok: true; updateId: string; revision: number; caseIds: string[] }
  | { ok: false; error: string };

export function parseConfirmRequest(payload: unknown): ConfirmRequestResult {
  const body = (payload ?? {}) as { updateId?: unknown; revision?: unknown; caseIds?: unknown };
  if (!isUpdateId(body.updateId)) return { ok: false, error: 'Unknown update. Reload the page.' };
  if (!isPositiveInt(body.revision)) return { ok: false, error: 'The revision being confirmed is missing. Reload the page.' };
  const raw = Array.isArray(body.caseIds) ? body.caseIds : [];
  const known = new Set(ALL_CASES.map((c) => c.id));
  const caseIds: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string' || !known.has(id)) return { ok: false, error: `Unknown test ${String(id)}.` };
    if (!caseIds.includes(id)) caseIds.push(id);
  }
  if (caseIds.length === 0) return { ok: false, error: 'Select at least one test.' };
  return { ok: true, updateId: body.updateId, revision: body.revision, caseIds };
}

const knownUpdate = (v: unknown) => (isUpdateId(v) ? v : undefined);

export type ImportRequestResult = { ok: true; updateId: string; text: string; softwareConfirmed: boolean } | { ok: false; error: string };

export function parseImportRequest(payload: unknown): ImportRequestResult {
  const { text, updateId, softwareConfirmed } = (payload ?? {}) as { text?: unknown; updateId?: unknown; softwareConfirmed?: unknown };
  const id = knownUpdate(updateId);
  if (!id) return { ok: false, error: 'The update being reviewed is missing. Reload the page.' };
  if (typeof text !== 'string' || text.trim() === '') return { ok: false, error: 'Paste at least one result row.' };
  if (text.length > 40_000) return { ok: false, error: 'That is too long. Paste at most 100 rows at once.' };
  return { ok: true, updateId: id, text, softwareConfirmed: softwareConfirmed === true };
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
  | { ok: true; updateId: string; revision: number; evidence: number; assumptions: string; answers: AssessmentAnswers }
  | { ok: false; error: string };

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** The answers to what the rules leave open. Every one but "open" needs the document it rests on. */
function parseChecks(raw: unknown): Parsed<{ checks: OutsideCheck[] }> {
  const checks: OutsideCheck[] = [];
  for (const item of Array.isArray(raw) ? raw.slice(0, 40) : []) {
    const c = (item ?? {}) as Record<keyof OutsideCheck, unknown>;
    const title = text(c.title, 80) || text(c.id, 80);
    const status = CHECK_STATUSES.find((s) => s === c.status);
    if (!text(c.id, 80) || !status) return { ok: false, error: `${title || 'One check'}: choose checked, not affected or still open.` };
    const reference = status === 'open' ? '' : text(c.reference, 300);
    if (status !== 'open' && reference.length < 3) return { ok: false, error: `${title}: name the document that shows it.` };
    checks.push({ id: text(c.id, 80), title, status, reference });
  }
  return { ok: true, checks };
}

export function parseAssessmentRequest(payload: unknown): AssessmentRequestResult {
  const body = (payload ?? {}) as { updateId?: unknown; revision?: unknown; evidence?: unknown; assumptions?: unknown; answers?: unknown };
  if (!isUpdateId(body.updateId)) return { ok: false, error: 'Unknown update. Reload the page.' };
  const evidence = body.evidence;
  const assumptions = text(body.assumptions, 100);
  if (!isPositiveInt(body.revision) || typeof evidence !== 'number' || !Number.isInteger(evidence) || evidence < 0 || !assumptions) {
    return { ok: false, error: 'The version being assessed is missing. Reload the page.' };
  }

  const a = (body.answers ?? {}) as Record<keyof AssessmentAnswers, unknown>;
  const otherSystems = text(a.otherSystems, 2000);
  if (otherSystems.length < 10) return { ok: false, error: 'Say what else you considered outside the modeled tests.' };
  const yesNo = (v: unknown): v is 'yes' | 'no' => v === 'yes' || v === 'no';
  if (!yesNo(a.changesFunctions)) return { ok: false, error: 'Say whether the update adds or alters a function.' };
  if (!yesNo(a.changesApprovalParameter)) return { ok: false, error: 'Say whether an approval parameter changes.' };
  if (!yesNo(a.changesInformationPackage)) return { ok: false, error: 'Say whether the information package has to change.' };
  const integrityReference = text(a.integrityReference, 300);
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
  const checked = parseChecks(a.checks);
  if (!checked.ok) return checked;
  if (answered && !authorityReference) return { ok: false, error: "Give the reference of the authority's answer." };

  return {
    ok: true,
    updateId: body.updateId,
    revision: body.revision,
    evidence,
    assumptions,
    answers: {
      otherSystems,
      changesFunctions: a.changesFunctions,
      changesApprovalParameter: a.changesApprovalParameter,
      changesInformationPackage: a.changesInformationPackage,
      rxswinAfter,
      ...(integrityReference && { integrityReference }),
      affectsType: a.affectsType,
      approvalSought: a.approvalSought,
      rationale,
      authorityStatus,
      authorityReference,
      ...(checked.checks.length > 0 && { checks: checked.checks }),
    },
  };
}

const APPROVAL_ID = /^A-\d{1,5}$/;
export const isApprovalId = (v: unknown): v is string => v === SAMPLE_APPROVAL_ID || (typeof v === 'string' && APPROVAL_ID.test(v));

/** The approval a page names; the sample when it names none. */
export function parseApprovalId(payload: unknown): Parsed<{ approvalId: string }> {
  const id = (payload as { approvalId?: unknown } | undefined)?.approvalId ?? SAMPLE_APPROVAL_ID;
  return isApprovalId(id) ? { ok: true, approvalId: id } : { ok: false, error: 'Unknown approval. Reload the page.' };
}

/** What changed, as a title of at most 120 characters. */
function titleFor(catalog: Pick<Catalog, 'parameters' | 'components' | 'baseline'>, edits: Record<string, number>, components: Record<string, string>): string {
  const { baseline } = catalog;
  const all = [
    ...Object.entries(edits).map(([k, v]) => changeText(catalog, k, baseline.parameters[k] ?? null, v)),
    ...Object.entries(components).map(([k, v]) => changeText(catalog, k, baseline.components[k] ?? null, v)),
  ];
  for (let shown = all.length; shown > 0; shown--) {
    const rest = all.length - shown;
    const title = `${all.slice(0, shown).join('; ')}${rest > 0 ? ` and ${rest} more` : ''}`;
    if (title.length <= 120) return title;
  }
  return `${all.length} changes to the approved software`;
}

/** A change to assess, checked against the approved software of its approval. */
export function parseNewUpdateRequest(payload: unknown, catalog: Pick<Catalog, 'parameters' | 'components' | 'baseline'>): Parsed<NewUpdate> {
  const body = (payload ?? {}) as Record<'title' | 'edits' | 'components' | 'retryOf', unknown>;
  const given = text(body.title, 200);
  if (given !== '' && (given.length < 5 || given.length > 120)) return { ok: false, error: 'Give the update a title of 5 to 120 characters.' };
  const parsed = parseEdits(body.edits, catalog.parameters);
  if (!parsed.ok) return parsed;
  const edits = Object.fromEntries(Object.entries(parsed.edits).filter(([k, v]) => catalog.baseline.parameters[k] !== v));

  const components: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawEdits(body.components))) {
    const def = catalog.components.find((c) => c.key === key);
    if (!def) return { ok: false, error: `${key} is not a component of the approved software.` };
    const version = text(value, 60);
    if (!version || version === catalog.baseline.components[key]) continue;
    if (!VERSION.test(version)) return { ok: false, error: `Write the version of ${def.label} like 4.2.0, without spaces.` };
    components[key] = version;
  }
  if (Object.keys(edits).length === 0 && Object.keys(components).length === 0) {
    return { ok: false, error: 'Change at least one value from the approved software.' };
  }
  const title = given || titleFor(catalog, edits, components);
  return { ok: true, title, edits, components, retryOf: isUpdateId(body.retryOf) ? body.retryOf : null };
}

export function parseAssumptionRequest(payload: unknown, catalog: Catalog): Parsed<NewAssumption> {
  const body = (payload ?? {}) as Record<'parameter' | 'lo' | 'hi' | 'caseIds' | 'basis' | 'expiresAt', unknown>;
  const def = catalog.parameters.find((p) => p.key === body.parameter && p.tryable);
  if (!def?.tryable) return { ok: false, error: 'Choose the braking value the assumption is about.' };
  const number = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  const [lo, hi] = [number(body.lo), number(body.hi)];
  const { tryable: bounds, unit } = def;
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo < bounds.lo || hi > bounds.hi || lo >= hi) {
    return { ok: false, error: `Give a range inside ${bounds.lo} to ${bounds.hi} ${unit}, lowest value first.` };
  }
  const known = new Set(catalog.approval.cases.map((c) => c.id));
  const caseIds = [...new Set(Array.isArray(body.caseIds) ? body.caseIds : [])].filter((id): id is string => known.has(id as string));
  if (caseIds.length === 0) return { ok: false, error: 'Choose the tests the assumption covers.' };
  const basis = text(body.basis, 1000);
  if (basis.length < 10) return { ok: false, error: 'Say what the assumption rests on, such as a study and its result.' };
  const expiresAt = text(body.expiresAt, 10);
  if (expiresAt && !isRealDate(expiresAt)) return { ok: false, error: 'Give the last valid day as a date.' };
  return { ok: true, parameter: def.key, lo, hi, caseIds, basis, expiresAt: expiresAt || null };
}

export function parseWithdrawRequest(payload: unknown): Parsed<{ assumptionId: string; reason: string }> {
  const body = (payload ?? {}) as { assumptionId?: unknown; reason?: unknown };
  const assumptionId = text(body.assumptionId, 64);
  if (!/^EQ-\d{1,6}$/.test(assumptionId)) return { ok: false, error: 'Unknown assumption. Reload the page.' };
  const reason = text(body.reason, 1000);
  if (reason.length < 10) return { ok: false, error: 'Say why the assumption no longer holds, in at least 10 characters.' };
  return { ok: true, assumptionId, reason };
}
