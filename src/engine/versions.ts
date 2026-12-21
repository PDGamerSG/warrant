// Two versions of a component that a named engineer calls the same for braking. A new
// version number alone does not say what changed inside, so without such a statement every
// run on the old version is lost. With one, only the values listed as changed still count.

import type { VersionStatement } from './types';

/** Whether two versions of a component are the same for braking. */
export type AlikeVersions = (component: string, a: string | undefined, b: string | undefined) => boolean;

export const isInForce = (s: VersionStatement, asOf: string): boolean => s.approvedAt <= asOf && !(s.withdrawnAt && s.withdrawnAt <= asOf);

/** The statements that lead from one version to another, step by step. Null when there is a gap. */
export function statementsBetween(statements: readonly VersionStatement[], component: string, a: string, b: string): VersionStatement[] | null {
  const ways = new Map<string, VersionStatement[]>([[a, []]]);
  const links = statements.filter((s) => s.component === component);
  for (let open = [a]; open.length > 0 && !ways.has(b); ) {
    const next: string[] = [];
    for (const at of open) {
      for (const s of links) {
        const other = s.from === at ? s.to : s.to === at ? s.from : null;
        if (other === null || ways.has(other)) continue;
        ways.set(other, [...ways.get(at)!, s]);
        next.push(other);
      }
    }
    open = next;
  }
  return ways.get(b) ?? null;
}

export function alikeVersions(statements: readonly VersionStatement[], asOf: string): AlikeVersions {
  const inForce = statements.filter((s) => isInForce(s, asOf));
  return (component, a, b) => a === b || (inForce.length > 0 && a !== undefined && b !== undefined && statementsBetween(inForce, component, a, b) !== null);
}

/** The statements in force that a pair of builds rests on, for the components that changed between them. */
export function statementsUsed(statements: readonly VersionStatement[], asOf: string, from: Record<string, string>, to: Record<string, string>): VersionStatement[] {
  const inForce = statements.filter((s) => isInForce(s, asOf));
  const used = Object.keys(to).flatMap((key) => (from[key] !== undefined && from[key] !== to[key] ? (statementsBetween(inForce, key, from[key], to[key]!) ?? []) : []));
  return [...new Set(used)];
}
