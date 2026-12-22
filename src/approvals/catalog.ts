// Everything Warrant knows about one approval: the cases, the approved software, the
// runs it rests on and the assumptions. The sample is one catalog, your own approvals
// are others; nothing else in the app knows the difference.

import type { EvaluateInput } from '../engine/evaluate';
import type {
  Approval,
  Assumption,
  Build,
  ComponentDef,
  ParameterDef,
  ParamValue,
  Resolution,
  TestRun,
  VersionStatement,
} from '../engine/types';

/** The range of a braking value that a reviewer can try. */
export interface Tryable {
  lo: number;
  hi: number;
  /** Slider step. */
  step: number;
  meaning: string;
}

export interface CatalogParameter extends ParameterDef {
  tryable?: Tryable;
}

export interface Catalog {
  approval: Approval;
  parameters: CatalogParameter[];
  components: ComponentDef[];
  /** The approved software. Every update starts from it. */
  baseline: Build;
  /** Approved and study builds, the baseline included. */
  builds: Build[];
  runs: TestRun[];
  assumptions: Assumption[];
  /** Raised when the bundled contents change; saved assessments then show as out of date. */
  version: string;
}

/** The end of an assumption: who withdrew it, when and why. */
export interface Withdrawal {
  assumptionId: string;
  reason: string;
  reviewer: string;
  /** ISO date. */
  date: string;
}

/** What people added to an approval since it was set up. Every list is append-only. */
export interface StoredEvidence {
  builds: Build[];
  runs: TestRun[];
  resolutions: Resolution[];
  assumptions: Assumption[];
  /** What engineers say about new versions of components. */
  statements: VersionStatement[];
  withdrawals: Withdrawal[];
}

export const NO_STORED_EVIDENCE: StoredEvidence = { builds: [], runs: [], resolutions: [], assumptions: [], statements: [], withdrawals: [] };

/** A stored revision's target build, as the engine needs it. */
export interface RevisionBuild {
  revision: number;
  buildId: string;
  buildSeq: number;
  parameters: Record<string, ParamValue>;
  components: Record<string, string>;
}

/** Assumptions expire and can be withdrawn, so an evaluation uses the current date. */
export const today = (nowMs = Date.now()): string => new Date(nowMs).toISOString().slice(0, 10);

/** The date where the day starts first, UTC+14. A run driven this morning in Seoul or Auckland is not in the future. */
export const latestToday = (nowMs = Date.now()): string => today(nowMs + 14 * 3_600_000);

/** Every assumption of the approval, the withdrawn ones marked. */
export function allAssumptions(catalog: Catalog, stored: Pick<StoredEvidence, 'assumptions' | 'withdrawals'>): Assumption[] {
  const ended = new Map(stored.withdrawals.map((w) => [w.assumptionId, w.date]));
  return [...catalog.assumptions, ...stored.assumptions].map((a) => {
    const withdrawnAt = ended.get(a.id) ?? a.withdrawnAt;
    return withdrawnAt ? { ...a, withdrawnAt } : a;
  });
}

/** Every statement about versions, the withdrawn ones marked. */
export function allStatements(stored: Pick<StoredEvidence, 'statements' | 'withdrawals'>): VersionStatement[] {
  const ended = new Map(stored.withdrawals.map((w) => [w.assumptionId, w.date]));
  return stored.statements.map((s) => (ended.has(s.id) ? { ...s, withdrawnAt: ended.get(s.id)! } : s));
}

/** Changes whenever an assumption or a statement is added or withdrawn. */
export const assumptionsVersion = (catalog: Catalog, stored: Pick<StoredEvidence, 'assumptions' | 'statements' | 'withdrawals'>): string => {
  const changes = stored.assumptions.length + stored.statements.length + stored.withdrawals.length;
  return changes === 0 ? catalog.version : `${catalog.version}+${changes}`;
};

/** Engine input for one revision of an update, optionally with draft edits on top. */
export function catalogInput(
  catalog: Catalog,
  updateId: string,
  revision: RevisionBuild,
  draftEdits: Record<string, ParamValue> = {},
  stored: StoredEvidence = NO_STORED_EVIDENCE,
  asOf: string = today(),
): EvaluateInput {
  const { approval, baseline } = catalog;
  const isDraft = Object.keys(draftEdits).length > 0;
  const to: Build = {
    id: isDraft ? `${revision.buildId}-draft` : revision.buildId,
    seq: revision.buildSeq,
    lineage: baseline.lineage,
    rxswin: baseline.rxswin,
    parameters: { ...revision.parameters, ...draftEdits },
    components: { ...revision.components },
  };
  const builds = new Map<string, Build>();
  for (const b of [...catalog.builds, ...stored.builds, to]) builds.set(b.id, b);
  return {
    approval,
    parameters: catalog.parameters,
    components: catalog.components,
    revision: { updateId, revision: revision.revision, fromBuild: baseline, toBuild: to },
    evidence: {
      builds: [...builds.values()],
      runs: [...catalog.runs, ...stored.runs],
      reports: [],
      assumptions: allAssumptions(catalog, stored),
      statements: allStatements(stored),
      resolutions: stored.resolutions,
    },
    access: { appCannotRead: new Set(), viewerCannotRead: new Set() },
    asOf,
  };
}
