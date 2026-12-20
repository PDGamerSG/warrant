import type { Catalog } from '../approvals/catalog';
import type { BuildChange } from '../engine/revision';
import type { ParamValue } from '../engine/types';
import type { StoredRevision } from '../store/types';

/** What a stored revision changes in the approved software. */
export function changeOf({ baseline }: Pick<Catalog, 'baseline'>, revision: Pick<StoredRevision, 'parameters' | 'components'>): BuildChange {
  const differing = <T extends ParamValue>(now: Record<string, T>, approved: Record<string, T>) =>
    Object.fromEntries(Object.entries(now).filter(([k, v]) => approved[k] !== v));
  return { parameters: differing(revision.parameters, baseline.parameters), components: differing(revision.components, baseline.components) };
}
