// Jira's fix versions as Warrant needs them.

import type { JiraRelease } from './port';

export interface FixVersion {
  id: string;
  name: string;
  released?: boolean;
  archived?: boolean;
  releaseDate?: string;
}

/** The versions that are still to come. An issue can carry released ones as well. */
export const openVersions = (versions: FixVersion[] | undefined): JiraRelease[] =>
  (versions ?? []).filter((v) => !v.released && !v.archived).map((v) => ({ id: String(v.id), name: v.name, date: v.releaseDate ?? null }));
