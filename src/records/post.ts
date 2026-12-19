// A saved assessment as a comment on the update's Jira work item, for people who do
// not open Warrant. The comment is a copy; the record in Warrant is the original.

import type { JiraPort } from '../jira/port';
import type { Store } from '../store/types';
import { loadReview } from '../updates/review';
import { toRecordViews } from './record-view';
import type { RecordView } from './record-labels';

export function assessmentLines(updateId: string, r: RecordView): string[] {
  const { scope, notification, authority } = r;
  return [
    `UN R156 assessment ${r.id} of ${updateId}, revision ${r.revision}, saved ${r.savedAt.slice(0, 16).replace('T', ' ')} UTC.`,
    `Scope: ${scope.approval}. ${scope.changes.join('; ')}. RXSWIN ${scope.rxswin} before, ${scope.rxswinAfter} after. Also considered: ${scope.otherSystems}`,
    `Evidence: ${r.summary}.`,
    `Notification: ${notification.affectsType ? 'affects the approved type' : 'does not affect the approved type'}; approval ${notification.approvalSought ? 'sought' : 'not sought'}. ${notification.rationale}`,
    `Authority: ${authority.label}${authority.reference ? ` (${authority.reference})` : ''}.`,
    ...(r.attention.length > 0 ? [`Open points: ${r.attention.join(' ')}`] : []),
    `SHA-256 ${r.digest}`,
    'This is the manufacturer’s own assessment. It is not an approval.',
  ];
}

export async function postAssessment(
  deps: { store: Store; jira: JiraPort; nowMs: () => number; actor: string },
  updateId: string,
  recordId: string,
): Promise<{ ok: true; issueKey: string } | { ok: false; error: string }> {
  const review = await loadReview(deps.store, updateId);
  const record = review && toRecordViews(await deps.store.listRecords(updateId), review).find((r) => r.id === recordId);
  if (!review || !record) return { ok: false, error: `${recordId} is not an assessment of ${updateId}.` };
  if (!record.digestVerified) return { ok: false, error: `${recordId} was changed after it was saved, so Warrant does not post it.` };
  await deps.jira.addComment(review.update.issueId, assessmentLines(updateId, record));
  await deps.store.audit({ actor: deps.actor, action: 'assessment-posted', subject: recordId, updateId }, deps.nowMs());
  return { ok: true, issueKey: review.update.issueKey };
}
