// What a change also touches and Warrant does not decide: the rest of the regulation, and other
// regulations the changed software serves. "All tests still count" must never read as
// "nothing left to do", so this stands beside every answer.

import { influencesGroup } from '../engine/evaluate';
import { ALL_GROUPS, REGULATIONS, type Regulation } from '../engine/regulation';
import type { Approval, Build, ComponentDef } from '../engine/types';
import type { CatalogParameter } from '../approvals/catalog';
import { listed } from './format';

export interface OpenQuestion {
  /** Stays the same, so a saved answer finds its question again. */
  id: string;
  title: string;
  why: string;
}

interface Software {
  approval: Pick<Approval, 'regulation'>;
  parameters: readonly CatalogParameter[];
  components: readonly ComponentDef[];
}

const braking = (influences: string[] | null) => ALL_GROUPS.some((g) => influencesGroup(influences, g));

/** Empty when the change touches neither braking nor software that serves another regulation. */
export function notDecided({ approval, parameters, components }: Software, from: Build, to: Build): OpenQuestion[] {
  const values = parameters.filter((p) => from.parameters[p.key] !== to.parameters[p.key]);
  const parts = components.filter((c) => from.components[c.key] !== to.components[c.key]);
  const items = [...values, ...parts];
  const regulations = [...new Set(items.flatMap((i) => i.regulations ?? []))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const others = regulations.map((regulation): OpenQuestion => {
    const serving = items.filter((i) => i.regulations?.includes(regulation)).map((i) => i.label);
    return {
      id: regulation,
      title: regulation,
      why: `${listed(serving)} also ${serving.length === 1 ? 'serves' : 'serve'} this regulation. Warrant works out the ${approval.regulation} tests only.`,
    };
  });
  return [...(items.some((i) => braking(i.influences)) ? restOf(REGULATIONS[approval.regulation], values.filter((p) => braking(p.influences)), from, to) : []), ...others];
}

function restOf({ name, falseReactions }: Regulation, changed: CatalogParameter[], from: Build, to: Build): OpenQuestion[] {
  const thresholds = changed.filter((p) => /^seconds before impact at which .*brak/.test(p.tryable?.meaning ?? ''));
  const moved = (p: CatalogParameter) => Number(to.parameters[p.key]) - Number(from.parameters[p.key]);
  const earlier = thresholds.some((p) => moved(p) > 0);
  const later = thresholds.some((p) => moved(p) < 0);
  return [
    {
      id: 'false-reactions',
      title: 'False reactions',
      why: earlier
        ? `The vehicle now brakes earlier, so it is more likely to brake without need. ${name} ${falseReactions} ask for this to be shown.`
        : later
          ? `The vehicle now brakes later, so braking without need is less likely. ${name} ${falseReactions} still ask for it to be shown.`
          : `A change to the braking software can change when the vehicle brakes without need. ${name} ${falseReactions} ask for this to be shown.`,
    },
    { id: 'failure-warning', title: 'Failure warning and switching off', why: 'Whether the driver is still told about a failure, and whether the system can be switched off only as allowed.' },
  ];
}
