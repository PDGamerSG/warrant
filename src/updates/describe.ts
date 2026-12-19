import type { Catalog } from '../approvals/catalog';
import type { BuildChange } from '../engine/revision';
import type { ParamValue } from '../engine/types';
import { withUnit } from '../view/format';

type Names = Pick<Catalog, 'parameters' | 'components'>;

/** One changed value or component in words, such as "Brake threshold: 1.2 s to 1.1 s". */
export function changeText(names: Names, key: string, from: ParamValue | null, to: ParamValue | null): string {
  const parameter = names.parameters.find((p) => p.key === key);
  const label = parameter?.label ?? names.components.find((c) => c.key === key)?.label ?? key;
  return `${label}: ${withUnit(from, parameter?.unit)} to ${withUnit(to, parameter?.unit)}`;
}

/** A change from the approved software, one line per item, for a Jira description. */
export function changeLines(catalog: Pick<Catalog, 'parameters' | 'components' | 'baseline'>, change: BuildChange): string[] {
  const { parameters, components, baseline } = catalog;
  return [
    ...Object.entries(change.parameters).map(([k, v]) => {
      const p = parameters.find((x) => x.key === k);
      return `${p?.label ?? k} (${k}) ${withUnit(baseline.parameters[k], p?.unit)} to ${withUnit(v, p?.unit)}`;
    }),
    ...Object.entries(change.components).map(
      ([k, v]) => `${components.find((c) => c.key === k)?.label ?? k} (${k}) ${baseline.components[k] ?? 'new'} to ${v}`,
    ),
  ];
}
