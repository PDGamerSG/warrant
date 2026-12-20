// Every update is decided against the approved software alone. A car that gets several
// updates in one release carries all of their changes at once, and no test has seen that.
// This merges the changes; the rule then decides the merged software like any other.

import type { BuildChange } from './revision';
import type { Build, ParamValue } from './types';

export interface ReleasePart {
  updateId: string;
  build: Build;
}

/** One value or component that the updates set differently. */
export interface ReleaseConflict {
  key: string;
  values: Array<{ updateId: string; value: ParamValue }>;
}

export interface MergedRelease {
  change: BuildChange;
  conflicts: ReleaseConflict[];
}

export function mergeRelease(baseline: Build, parts: readonly ReleasePart[]): MergedRelease {
  const conflicts: ReleaseConflict[] = [];
  const merge = <T extends ParamValue>(approved: Record<string, T>, valuesOf: (b: Build) => Record<string, T>): Record<string, T> => {
    const set = new Map<string, Array<{ updateId: string; value: T }>>();
    for (const { updateId, build } of parts) {
      for (const [key, value] of Object.entries(valuesOf(build))) {
        if (value !== approved[key]) set.set(key, [...(set.get(key) ?? []), { updateId, value }]);
      }
    }
    for (const [key, values] of set) if (new Set(values.map((v) => v.value)).size > 1) conflicts.push({ key, values });
    return Object.fromEntries([...set].map(([key, values]) => [key, values[0]!.value]));
  };
  return {
    change: {
      parameters: merge(baseline.parameters, (b) => b.parameters),
      components: merge(baseline.components, (b) => b.components),
    },
    conflicts,
  };
}
