// The manufacturer's assessment of one update revision, as UN R156 asks for it.
// A saved record never changes; a later assessment supersedes it.

import type { CaseState, HoldReason, NeedsEvidenceReason, ParamValue, Resolution, RunCounts, VersionStatement } from '../engine/types';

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
  'further-tests-required',
  'extension-granted',
  'refused',
] as const;
export type AuthorityStatus = (typeof AUTHORITY_STATUSES)[number];

export const CHECK_STATUSES = ['done', 'not-affected', 'open'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

/** A person's answer to something the change touches and the rules do not decide. */
export interface OutsideCheck {
  /** The question it answers, as view/not-decided.ts names it. */
  id: string;
  title: string;
  status: CheckStatus;
  /** The document behind it. Empty only while it is open. */
  reference: string;
}

/** The reviewer's own answers. The engine never fills these in. */
export interface AssessmentAnswers {
  /** Scope: what was considered outside the modeled R152 cases. */
  otherSystems: string;
  /** One for each question the rules leave open. Missing in records saved before 21 December 2026. */
  checks?: OutsideCheck[];
  /** Whether the update adds, alters or enables a function (R156 7.1.1.9). */
  changesFunctions: YesNo;
  /** Whether it changes a parameter used for the approval (R156 7.1.2.5). */
  changesApprovalParameter: YesNo;
  /** Whether the information package has to change (R156 7.1.1.9 a). */
  changesInformationPackage: YesNo;
  /** The RXSWIN the updated software carries (R156 7.1.1.3). */
  rxswinAfter: string;
  /** Checksum of the updated software, or where its integrity data is kept (R156 7.1.2.3). */
  integrityReference?: string;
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
  reason: NeedsEvidenceReason | HoldReason | null;
  runsNeeded: number;
  cited: Array<{ id: string; ref: string; buildId: string; date: string }>;
  /** Failed runs considered for the case, with how each was resolved. */
  failures: Array<{
    id: string;
    ref: string;
    resolution: { kind: Resolution['kind']; technicalServiceRef: string; note: string; reviewer: string } | null;
  }>;
  assumption: { id: string; parameter: string; lo: number; hi: number; basis: string; reviewer: string; approvedAt: string } | null;
}

export interface Configuration {
  parameters: Record<string, ParamValue>;
  components: Record<string, string>;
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
    purpose: string;
    revision: number;
    fromBuildId: string;
    toBuildId: string;
    /** The whole AEB-relevant configuration, not only what changed (R156 7.1.2.2). */
    before: Configuration;
    after: Configuration;
    changes: Array<{ key: string; from: ParamValue | null; to: ParamValue | null }>;
  };
  cases: SnapshotCase[];
  /** What engineers stated about the new versions in this update. Missing when nothing was. */
  statements?: VersionStatement[];
  /** Runs performed and failed per test group. Records saved before groups existed have `failedRuns` instead. */
  runCounts?: RunCounts | null;
  failedRuns?: { performed: number; failed: number } | null;
}

export interface AssessmentRecord {
  id: string;
  updateId: string;
  revision: number;
  vector: InputVector;
  /** SHA-256 of the canonical JSON of everything else in the record, except `resealed`. */
  digest: string;
  /** Set when the id of a closed account was erased: the day, and the digest before that. */
  resealed?: { on: string; from: string };
  snapshot: EvidenceSnapshot;
  answers: AssessmentAnswers;
  reviewer: string;
  savedAt: string;
  supersedesId: string | null;
}

/** What a second person said about one assessment. Never changed; a new assessment needs a new one. */
export interface Signature {
  recordId: string;
  updateId: string;
  /** The digest of the assessment that was read. */
  digest: string;
  decision: 'agreed' | 'objected';
  /** Empty when the person agreed without a remark. */
  note: string;
  reviewer: string;
  signedAt: string;
}
