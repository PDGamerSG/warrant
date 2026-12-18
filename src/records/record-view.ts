// The assessment history as the reviewer sees it: which record is current, why
// an older one no longer is, and whether the stored snapshot still matches its digest.

import { digestOf } from './assessment';
import type { AssessmentRecord, AuthorityStatus, InputVector } from './types';

export const AUTHORITY_LABEL: Record<AuthorityStatus, string> = {
  'not-notified': 'Not notified',
  'notified-pending': 'Notified, answer pending',
  'conformity-accepted': 'Continuing conformity accepted',
  'extension-granted': 'Extension granted',
  refused: 'Refused',
};

export interface RecordView {
  id: string;
  revision: number;
  status: 'current' | 'out-of-date' | 'superseded';
  statusText: string;
  summary: string;
  digest: string;
  digestVerified: boolean;
  /** Something the saved answers leave open under R156, or null. */
  attention: string | null;
  scope: { approval: string; rxswin: string; changes: string[]; otherSystems: string };
  notification: { affectsType: boolean; approvalSought: boolean; rationale: string };
  authority: { label: string; reference: string };
  reviewer: string;
  savedAt: string;
  supersedesId: string | null;
}

function status(record: AssessmentRecord, isLatest: boolean, now: InputVector): Pick<RecordView, 'status' | 'statusText'> {
  if (!isLatest) return { status: 'superseded', statusText: 'A later assessment replaced this one.' };
  const was = record.vector;
  if (was.revision !== now.revision) {
    return { status: 'out-of-date', statusText: `${now.updateId} is now at revision ${now.revision}.` };
  }
  if (was.evidence !== now.evidence) {
    return { status: 'out-of-date', statusText: 'Evidence was added after this assessment.' };
  }
  if (was.assumptions !== now.assumptions || was.profile !== now.profile) {
    return { status: 'out-of-date', statusText: 'The assumptions or the regulation profile changed.' };
  }
  return { status: 'current', statusText: 'Matches the current revision and evidence.' };
}

/** Newest first. */
export function toRecordViews(records: AssessmentRecord[], now: InputVector): RecordView[] {
  return records
    .map((r, i): RecordView => {
      const { approval, update, cases } = r.snapshot;
      const supported = cases.filter((c) => c.state.startsWith('carried-forward')).length;
      const open = r.answers.affectsType === 'yes' && r.answers.authorityStatus === 'not-notified';
      return {
        id: r.id,
        revision: r.revision,
        ...status(r, i === records.length - 1, now),
        summary: `${supported} of ${cases.length} modeled cases supported`,
        digest: r.digest,
        digestVerified: digestOf(r.snapshot) === r.digest,
        attention: open
          ? 'The reviewer found an effect on the approved type and recorded no notification (R156 8.1).'
          : null,
        scope: {
          approval: `${approval.regulation}, ${approval.series} series, Supplement ${approval.supplement} (${approval.sourceRef})`,
          rxswin: approval.rxswin,
          changes: update.changes.map((c) => `${c.key}: ${c.from ?? '—'} to ${c.to ?? '—'}`),
          otherSystems: r.answers.otherSystems,
        },
        notification: {
          affectsType: r.answers.affectsType === 'yes',
          approvalSought: r.answers.approvalSought === 'yes',
          rationale: r.answers.rationale,
        },
        authority: { label: AUTHORITY_LABEL[r.answers.authorityStatus], reference: r.answers.authorityReference },
        reviewer: r.reviewer,
        savedAt: r.savedAt,
        supersedesId: r.supersedesId,
      };
    })
    .reverse();
}
