import { isUpdateId } from './edits';

/** The update named in the page address (`?update=U-101`), or the AEB update. */
export function updateFromLocation(location: string | undefined): string {
  const named = /[?&]update=([^&#]+)/.exec(location ?? '')?.[1];
  return isUpdateId(named) ? named : 'U-102';
}
