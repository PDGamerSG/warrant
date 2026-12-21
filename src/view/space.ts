/**
 * The space to start with on the page in the Apps menu: the one that holds the newest work
 * item of Warrant. Before there is one, the first space, so that the sample can be loaded at
 * once; the page names it, and another one can be chosen. A work item in a space the person
 * cannot use says that the right one is not in the list, so then they choose.
 */
export function defaultSpace(spaces: Array<{ id: string; key: string }>, issueKeys: Array<string | null>): string | null {
  const newest = issueKeys.filter((k) => k !== null).at(-1);
  if (spaces.length === 1 || !newest) return spaces[0]?.id ?? null;
  return spaces.find((s) => newest?.startsWith(`${s.key}-`))?.id ?? null;
}
