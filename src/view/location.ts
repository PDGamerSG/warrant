import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import type { KnownUpdate } from '../updates/known';
import { isUpdateId } from './edits';

/**
 * The update the page opens on: the one in its address (`?update=U-101`), or the sample's
 * U-102. A team that works on its own approval and never loaded the sample starts with its
 * newest update instead.
 */
export function updateFromLocation(location: string | undefined, updates: readonly Pick<KnownUpdate, 'id' | 'approvalId' | 'stored'>[] = []): string {
  const named = /[?&]update=([^&#]+)/.exec(location ?? '')?.[1];
  if (isUpdateId(named)) return named;
  const sampleLoaded = updates.some((u) => u.stored && u.approvalId === SAMPLE_APPROVAL_ID);
  const own = updates.filter((u) => u.stored && u.approvalId !== SAMPLE_APPROVAL_ID);
  const newest = [...own].sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }))[0];
  return sampleLoaded || !newest ? 'U-102' : newest.id;
}
