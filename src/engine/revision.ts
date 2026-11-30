import type { Build, ParamValue } from './types';

export interface BuildChange {
  parameters: Record<string, ParamValue>;
  components: Record<string, string>;
}

/** The target build of an update revision: the from-build with the revision's changes applied. */
export function applyChange(from: Build, change: BuildChange, id: string, seq: number): Build {
  return {
    id,
    seq,
    lineage: from.lineage,
    rxswin: from.rxswin,
    parameters: { ...from.parameters, ...change.parameters },
    components: { ...from.components, ...change.components },
  };
}
