// The updates a page offers: the stored ones, and each sample update that is not
// loaded yet as a preview, so a half-finished load can always be finished.

import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import { SAMPLE_UPDATES } from '../sample/aeb-sample';
import type { StoredUpdate } from '../store/types';

export interface KnownUpdate {
  id: string;
  summary: string;
  approvalId: string;
  stored: boolean;
  /** Null for a preview, and for a sample update whose work item the viewer cannot open. */
  issueKey: string | null;
  currentRevision: number;
}

const isSample = (id: string) => SAMPLE_UPDATES.some((u) => u.id === id);

export function knownUpdates(stored: StoredUpdate[], visible: ReadonlySet<string>): KnownUpdate[] {
  const have = new Set(stored.map((u) => u.id));
  return [
    ...SAMPLE_UPDATES.filter((u) => !have.has(u.id)).map((u) => ({
      id: u.id,
      summary: u.summary,
      approvalId: SAMPLE_APPROVAL_ID,
      stored: false,
      issueKey: null,
      currentRevision: 0,
    })),
    // The sample is open to everyone. Any other update is as hidden as its work item.
    ...stored.filter((u) => visible.has(u.id) || isSample(u.id)).map((u) => ({
      id: u.id,
      // Updates stored before titles were kept take the sample's.
      summary: u.summary || (SAMPLE_UPDATES.find((s) => s.id === u.id)?.summary ?? ''),
      approvalId: u.approvalId,
      stored: true,
      issueKey: visible.has(u.id) ? u.issueKey : null,
      currentRevision: u.currentRevision,
    })),
  ].sort((a, b) => a.id.localeCompare(b.id));
}
