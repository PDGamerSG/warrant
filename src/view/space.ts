/**
 * The space to start with on the page in the Apps menu: the only one, or the one that
 * holds the newest work item of Warrant. Otherwise the person chooses.
 */
export function defaultSpace(spaces: Array<{ id: string; key: string }>, issueKeys: Array<string | null>): string | null {
  if (spaces.length === 1) return spaces[0]!.id;
  const newest = issueKeys.filter((k) => k !== null).at(-1);
  return spaces.find((s) => newest?.startsWith(`${s.key}-`))?.id ?? null;
}
