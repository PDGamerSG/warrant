// What UN R152 also asks for and Warrant does not decide. "All tests still count" must never
// read as "nothing left to do", so this stands beside every answer about a braking change.

import { influencesGroup } from '../engine/evaluate';
import { ALL_GROUPS } from '../engine/regulation';
import type { Build, ComponentDef } from '../engine/types';
import type { CatalogParameter } from '../approvals/catalog';

export interface OpenQuestion {
  title: string;
  why: string;
}

interface Software {
  parameters: readonly CatalogParameter[];
  components: readonly ComponentDef[];
}

const braking = (influences: string[] | null) => ALL_GROUPS.some((g) => influencesGroup(influences, g));

/** Empty when nothing that influences braking changed. */
export function notDecided({ parameters, components }: Software, from: Build, to: Build): OpenQuestion[] {
  const changed = parameters.filter((p) => braking(p.influences) && from.parameters[p.key] !== to.parameters[p.key]);
  const parts = components.filter((c) => braking(c.influences) && from.components[c.key] !== to.components[c.key]);
  if (changed.length + parts.length === 0) return [];

  const thresholds = changed.filter((p) => /^seconds before impact at which .*brak/.test(p.tryable?.meaning ?? ''));
  const moved = (p: CatalogParameter) => Number(to.parameters[p.key]) - Number(from.parameters[p.key]);
  const earlier = thresholds.some((p) => moved(p) > 0);
  const later = thresholds.some((p) => moved(p) < 0);
  return [
    {
      title: 'False reactions',
      why: earlier
        ? 'The car now brakes earlier, so it is more likely to brake without need. UN R152 5.1.6 and Annex 3 ask for this to be shown.'
        : later
          ? 'The car now brakes later, so braking without need is less likely. UN R152 5.1.6 and Annex 3 still ask for it to be shown.'
          : 'A change to the braking software can change when the car brakes without need. UN R152 5.1.6 and Annex 3 ask for this to be shown.',
    },
    { title: 'Failure warning and switching off', why: 'Whether the driver is still told about a failure, and whether the system can be switched off only as allowed.' },
  ];
}
