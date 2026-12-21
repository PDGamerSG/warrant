// A saved assessment as a comment on the update's Jira work item, for people who do
// not open Warrant. The comment is a copy; the record in Warrant is the original.

import { allAssumptions } from '../approvals/catalog';
import type { JiraPort } from '../jira/port';
import type { Store } from '../store/types';
import { loadReview } from '../updates/review';
import { auditFile } from './audit-file';
import { toDossier } from './dossier';
import { renderPdf } from './pdf';
import { toRecordViews } from './record-view';
import type { RecordView } from './record-labels';

export function assessmentLines(updateId: string, r: RecordView): string[] {
  const { scope, notification, authority } = r;
  return [
    `UN R156 assessment ${r.id} of ${updateId}, revision ${r.revision}, saved ${r.savedAt.slice(0, 16).replace('T', ' ')} UTC.`,
    `Scope: ${scope.approval}. ${scope.changes.join('; ')}. RXSWIN ${scope.rxswin} before, ${scope.rxswinAfter} after${scope.integrityReference ? ` (integrity data: ${scope.integrityReference})` : ''}. Also considered: ${scope.otherSystems}`,
    `Evidence: ${r.summary}.`,
    ...(r.checks.length > 0 ? [`Outside the rules: ${r.checks.map((c) => `${c.title}: ${c.label.toLowerCase()}${c.reference ? ` (${c.reference})` : ''}`).join('; ')}.`] : []),
    `Notification: ${notification.affectsType ? 'affects the approved type' : 'does not affect the approved type'}; approval ${notification.approvalSought ? 'sought' : 'not sought'}. ${notification.rationale}`,
    `Authority: ${authority.label}${authority.reference ? ` (${authority.reference})` : ''}.`,
    ...(r.signature ? [`Second person: ${r.signature.decision} on ${r.signature.at.slice(0, 10)}${r.signature.note ? `. ${r.signature.note}` : ''}.`.replace(/\.\.$/, '.')] : ['No second person has signed it yet.']),
    ...(r.attention.length > 0 ? [`Open points: ${r.attention.join(' ')}`] : []),
    `SHA-256 ${r.digest}`,
    'This is the manufacturer’s own assessment. It is not an approval.',
  ];
}

export interface PostDeps {
  store: Store;
  jira: JiraPort;
  nowMs: () => number;
  actor: string;
}

/** A saved assessment that is still what it was, with the update it belongs to. */
async function intact(deps: Pick<PostDeps, 'store'>, updateId: string, recordId: string) {
  const review = await loadReview(deps.store, updateId);
  const records = review ? await deps.store.listRecords(updateId) : [];
  const record = records.find((r) => r.id === recordId);
  const signatures = review ? await deps.store.listSignatures(updateId) : [];
  const view = review && toRecordViews(records, review, signatures).find((r) => r.id === recordId);
  if (!review || !record || !view) return { error: `${recordId} is not an assessment of ${updateId}.` };
  if (!view.digestVerified) return { error: `${recordId} was changed after it was saved, so Warrant does not pass it on.` };
  return { review, record, view, signature: signatures.find((x) => x.recordId === recordId) };
}

export async function postAssessment(
  deps: PostDeps,
  updateId: string,
  recordId: string,
): Promise<{ ok: true; issueKey: string } | { ok: false; error: string }> {
  const found = await intact(deps, updateId, recordId);
  if ('error' in found) return { ok: false, error: found.error! };
  const { update } = found.review;
  await deps.jira.addComment(update.issueId, assessmentLines(updateId, found.view));
  await deps.store.audit({ actor: deps.actor, action: 'assessment-posted', subject: recordId, updateId }, deps.nowMs());
  return { ok: true, issueKey: update.issueKey };
}

export type MadeFile = { ok: true; file: { name: string; text: string | Uint8Array }; issue: { id: string; key: string }; digest: string; revision: number } | { ok: false; error: string };

/** The assessment as a file that can be checked without Warrant. */
export async function assessmentFile(deps: Pick<PostDeps, 'store'>, updateId: string, recordId: string): Promise<MadeFile> {
  const found = await intact(deps, updateId, recordId);
  if ('error' in found) return { ok: false, error: found.error! };
  const { record, review } = found;
  return { ok: true, file: auditFile(record), issue: { id: review.update.issueId, key: review.update.issueKey }, digest: record.digest, revision: record.revision };
}

/** The dossier for the Technical Service, made from the saved assessment. */
export async function dossierFile(deps: Pick<PostDeps, 'store'>, updateId: string, recordId: string): Promise<MadeFile> {
  const found = await intact(deps, updateId, recordId);
  if ('error' in found) return { ok: false, error: found.error! };
  const { record, review, signature } = found;
  const { update, catalog, stored } = review;
  const dossier = toDossier({ record, catalog, issueKey: update.issueKey, summary: update.summary, assumptions: allAssumptions(catalog, stored), signature });
  return {
    ok: true,
    file: { name: dossier.fileName, text: await renderPdf(dossier, record.savedAt) },
    issue: { id: update.issueId, key: update.issueKey },
    digest: record.digest,
    revision: record.revision,
  };
}

export type AttachOutcome = { ok: true; issueKey: string; name: string } | { ok: false; error: string };

/** The fingerprint inside the file proves nothing alone, so the same one goes into a comment first. */
export async function attachAssessment(deps: PostDeps, updateId: string, recordId: string): Promise<AttachOutcome> {
  const made = await assessmentFile(deps, updateId, recordId);
  if (!made.ok) return made;
  const { file, issue } = made;
  await deps.jira.addComment(issue.id, [
    `${file.name} is UN R156 assessment ${recordId} of ${updateId}, revision ${made.revision}.`,
    `SHA-256 ${made.digest}`,
    'A copy of the file is unchanged if this fingerprint can be made from it again. The file says how.',
  ]);
  await deps.jira.attach(issue.id, file);
  await deps.store.audit({ actor: deps.actor, action: 'assessment-attached', subject: recordId, updateId }, deps.nowMs());
  return { ok: true, issueKey: issue.key, name: file.name };
}

export async function attachDossier(deps: PostDeps, updateId: string, recordId: string): Promise<AttachOutcome> {
  const made = await dossierFile(deps, updateId, recordId);
  if (!made.ok) return made;
  await deps.jira.attach(made.issue.id, made.file);
  await deps.store.audit({ actor: deps.actor, action: 'dossier-attached', subject: recordId, updateId }, deps.nowMs());
  return { ok: true, issueKey: made.issue.key, name: made.file.name };
}
