// The manufacturer's assessment of one update revision, as UN R156 asks for it.
// A saved record never changes; a later assessment supersedes it.

import type { CaseState, NeedsEvidenceReason, ParamValue } from '../engine/types';

/** The exact inputs an evaluation was computed from. */
export interface InputVector {
  updateId: string;
  revision: number;
  /** Imported runs plus resolutions. Both are append-only, so any new evidence raises it. */
  evidence: number;
  /** Version of the equivalence assumptions. */
  assumptions: string;
  /** Regulation edition behind the modeled cases. */
  profile: string;
}

export type YesNo = 'yes' | 'no';

export const AUTHORITY_STATUSES = [
  'not-notified',
  'notified-pending',
  'conformity-accepted',
  'extension-granted',
  'refused',
] as const;
export type AuthorityStatus = (typeof AUTHORITY_STATUSES)[number];

/** The reviewer's own answers. The engine never fills these in. */
export interface AssessmentAnswers {
  /** Scope: what was considered outside the modeled R152 cases. */
  otherSystems: string;
  /** Notification: whether the change affects the approved type's performance or documentation. */
  affectsType: YesNo;
  approvalSought: YesNo;
  rationale: string;
  authorityStatus: AuthorityStatus;
  /** The authority's document or letter reference. */
  authorityReference: string;
}

export interface SnapshotCase {
  caseId: string;
  state: CaseState;
  reason: NeedsEvidenceReason | null;
  cited: Array<{ id: string; ref: string; buildId: string; date: string }>;
  assumption: { id: string; parameter: string; lo: number; hi: number } | null;
}

/** Everything the evidence answer rests on, frozen when the record is saved. */
export interface EvidenceSnapshot {
  approval: {
    id: string;
    regulation: string;
    series: string;
    supplement: number;
    sourceRef: string;
    vehicleVariant: string;
    testPlanRevision: string;
    rxswin: string;
  };
  update: {
    id: string;
    revision: number;
    fromBuildId: string;
    toBuildId: string;
    changes: Array<{ key: string; from: ParamValue | null; to: ParamValue | null }>;
  };
  cases: SnapshotCase[];
}

export interface AssessmentRecord {
  id: string;
  updateId: string;
  revision: number;
  vector: InputVector;
  /** SHA-256 of the canonical JSON of the snapshot. */
  digest: string;
  snapshot: EvidenceSnapshot;
  answers: AssessmentAnswers;
  reviewer: string;
  savedAt: string;
  supersedesId: string | null;
}
