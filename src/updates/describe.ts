import type { BuildChange } from '../engine/revision';
import { BASELINE, SAMPLE_COMPONENTS, SAMPLE_PARAMETERS } from '../sample/aeb-sample';
import { withUnit } from '../view/format';

/** A change from the approved software, one line per item, for a Jira description. */
export function changeLines(change: BuildChange): string[] {
  const parameter = (key: string) => SAMPLE_PARAMETERS.find((p) => p.key === key);
  const component = (key: string) => SAMPLE_COMPONENTS.find((c) => c.key === key);
  return [
    ...Object.entries(change.parameters).map(([k, v]) => {
      const p = parameter(k);
      return `${p?.label ?? k} (${k}) ${withUnit(BASELINE.parameters[k], p?.unit)} to ${withUnit(v, p?.unit)}`;
    }),
    ...Object.entries(change.components).map(
      ([k, v]) => `${component(k)?.label ?? k} (${k}) ${BASELINE.components[k] ?? 'new'} to ${v}`,
    ),
  ];
}
