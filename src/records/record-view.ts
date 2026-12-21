// The assessment history as the reviewer sees it: which record is current, why
// an older one no longer is, and whether the stored snapshot still matches its digest.

import type { RegulationName } from '../engine/types';
import { failedShares } from '../engine/effort';
import { GROUP_LABEL, REGULATIONS } from '../engine/regulation';
import { isIntact } from './seal';
import { AUTHORITY_LABEL, CHECK_LABEL, type RecordView } from './record-labels';
import { rxswinMustChange } from './register';
import type { AssessmentRecord, InputVector, Signature } from './types';
import type { UpdateResult } from '../engine/types';
import { changeText } from '../updates/describe';
import type { Review } from '../updates/review';

function status(record: AssessmentRecord, isLatest: boolean, now: InputVector, result: UpdateResult): Pick<RecordView, 'status' | 'statusText'> {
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
  // The inputs are the same, but an assumption can start or expire by date alone.
  const states = new Map(result.cases.map((c) => [c.caseId, c.state]));
  if (record.snapshot.cases.some((c) => states.get(c.caseId) !== c.state)) {
    return { status: 'out-of-date', statusText: 'An assumption started or expired after this assessment.' };
  }
  return { status: 'current', statusText: 'Matches the current revision and evidence.' };
}

/** What the saved answers leave open, or where they contradict each other. */
function attention({ snapshot, answers }: AssessmentRecord): string[] {
  const open = snapshot.cases.filter((c) => !c.state.startsWith('carried-forward'));
  const runs = open.reduce((n, c) => n + c.runsNeeded, 0);
  const answered = answers.authorityStatus === 'conformity-accepted' || answers.authorityStatus === 'extension-granted';
  const tooMany = failedShares(snapshot.runCounts ?? (snapshot.failedRuns ? { car: snapshot.failedRuns } : {})).filter((s) => s.aboveLimit);
  const unanswered = (answers.checks ?? []).filter((c) => c.status === 'open').map((c) => c.title);
  // Named in every record, also in those saved before there was a second regulation.
  const { short, share } = REGULATIONS[snapshot.approval.regulation as RegulationName] ?? REGULATIONS['UN R152'];
  const notes: Array<[boolean, string]> = [
    [open.length > 0, `${open.length} ${open.length === 1 ? 'test still needs' : 'tests still need'} ${runs} new ${runs === 1 ? 'run' : 'runs'}.`],
    ...tooMany.map((s): [boolean, string] => [true, `More than ${s.limit}% of the ${GROUP_LABEL[s.group]} runs failed (${short} ${share}).`]),
    [
      answers.affectsType === 'yes' && answers.authorityStatus === 'not-notified',
      `The change affects the approved type, but no notification is recorded (${short} 7.1).`,
    ],
    [
      answers.changesApprovalParameter === 'yes' && answers.affectsType === 'no',
      'An approval parameter changes, but the approved type is said to be unaffected.',
    ],
    [answers.changesApprovalParameter === 'yes' && answers.approvalSought === 'no', 'An approval parameter changes, but approval was not sought.'],
    [answers.authorityStatus === 'extension-granted' && answers.approvalSought === 'no', 'An extension is recorded, but approval was not sought.'],
    [rxswinMustChange(snapshot.approval.rxswin, answers.rxswinAfter, answers.authorityStatus), 'An extension was granted, so the RXSWIN has to change (R156 7.2.1.2.1).'],
    [unanswered.length > 0, `Still to be checked by a person: ${unanswered.join('; ')}.`],
    [answered && open.length > 0, 'The authority has answered while tests are still open.'],
  ];
  return notes.filter(([applies]) => applies).map(([, text]) => text);
}

/** Newest first. */
export function toRecordViews(
  records: AssessmentRecord[],
  { vector: now, catalog, result }: Pick<Review, 'vector' | 'catalog' | 'result'>,
  signatures: readonly Signature[] = [],
): RecordView[] {
  return records
    .map((r, i): RecordView => {
      const { approval, update, cases } = r.snapshot;
      const signed = signatures.find((s) => s.recordId === r.id);
      const supported = cases.filter((c) => c.state.startsWith('carried-forward')).length;
      return {
        id: r.id,
        revision: r.revision,
        ...status(r, i === records.length - 1, now, result),
        summary: `${supported} of ${cases.length} tests still count`,
        digest: r.digest,
        digestVerified: isIntact(r),
        resealed: r.resealed ?? null,
        attention: [...attention(r), ...(signed?.decision === 'objected' ? [`A second person objected: ${signed.note}`] : [])],
        // Erasing a closed account renews the digest; the signature was given for the one before.
        signature: signed
          ? { by: signed.reviewer, at: signed.signedAt, decision: signed.decision, note: signed.note, fits: signed.digest === r.digest || signed.digest === r.resealed?.from }
          : null,
        scope: {
          approval: `${approval.regulation}, ${approval.series} series, Supplement ${approval.supplement} (${approval.sourceRef})`,
          rxswin: approval.rxswin,
          rxswinAfter: r.answers.rxswinAfter,
          integrityReference: r.answers.integrityReference ?? null,
          changesFunctions: r.answers.changesFunctions === 'yes',
          changesApprovalParameter: r.answers.changesApprovalParameter === 'yes',
          changesInformationPackage: r.answers.changesInformationPackage === 'yes',
          changes: update.changes.map((c) => changeText(catalog, c.key, c.from, c.to)),
          otherSystems: r.answers.otherSystems,
        },
        checks: (r.answers.checks ?? []).map((c) => ({ title: c.title, label: CHECK_LABEL[c.status], open: c.status === 'open', reference: c.reference })),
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
