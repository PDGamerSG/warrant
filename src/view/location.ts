import { SAMPLE_UPDATES } from '../sample/aeb-sample';

/** The update named in the page address (`?update=U-101`), or the AEB update. */
export function updateFromLocation(location: string | undefined): string {
  const named = /[?&]update=([^&#]+)/.exec(location ?? '')?.[1];
  return SAMPLE_UPDATES.find((u) => u.id === named)?.id ?? 'U-102';
}
