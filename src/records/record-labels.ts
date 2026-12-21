// The parts of a saved assessment the page needs. Kept apart from record-view.ts,
// which computes digests with node:crypto and cannot run in the browser.

import type { AuthorityStatus, CheckStatus } from './types';

export const AUTHORITY_LABEL: Record<AuthorityStatus, string> = {
  'not-notified': 'Not notified',
  'notified-pending': 'Notified, answer pending',
  'conformity-accepted': 'Continuing conformity accepted',
  'further-tests-required': 'Further tests required',
  'extension-granted': 'Extension granted',
  refused: 'Refused',
};

export const CHECK_LABEL: Record<CheckStatus, string> = { done: 'Checked', 'not-affected': 'Not affected', open: 'Still open' };

export interface RecordView {
  id: string;
  revision: number;
  status: 'current' | 'out-of-date' | 'superseded';
  statusText: string;
  summary: string;
  digest: string;
  digestVerified: boolean;
  /** Set when the id of a closed account was erased from it. */
  resealed: { on: string; from: string } | null;
  /** What the saved answers leave open, or where they contradict each other. */
  attention: string[];
  scope: { approval: string; rxswin: string; rxswinAfter: string; integrityReference: string | null; changes: string[]; otherSystems: string; changesFunctions: boolean; changesApprovalParameter: boolean; changesInformationPackage: boolean };
  /** What people answered where the rules do not decide. */
  checks: Array<{ title: string; label: string; open: boolean; reference: string }>;
  notification: { affectsType: boolean; approvalSought: boolean; rationale: string };
  authority: { label: string; reference: string };
  /** What a second person said about it, or null while nobody has. */
  signature: { by: string; at: string; decision: 'agreed' | 'objected'; note: string; /** Whether it was given for this content. */ fits: boolean } | null;
  reviewer: string;
  savedAt: string;
  supersedesId: string | null;
}
