// The log of an update, one sentence per entry.

import type { Catalog } from '../approvals/catalog';
import { caseLabel } from '../engine/regulation';
import type { HistoryEntry } from '../store/types';
import { withUnit } from './format';

export interface HistoryLine {
  /** Such as "2026-12-19 10:15 UTC". */
  at: string;
  /** Jira account id. */
  actor: string;
  text: string;
}

type Detail = Record<string, unknown>;
const list = (v: unknown): Detail[] => (Array.isArray(v) ? (v as Detail[]) : []);
const several = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const OUTCOMES: Array<[string, string]> = [
  ['created', 'created'],
  ['retargeted', 'given the new target'],
  ['reopened', 'reopened'],
  ['unchanged', 'already up to date'],
  ['no-longer-needed', 'no longer needed'],
  ['pending-resolution', 'waiting for Jira'],
  ['failed', 'failed'],
];

function sentence(e: HistoryEntry, catalog: Catalog): string {
  const d = e.detail ?? {};
  const label = (id: unknown) => {
    const c = catalog.approval.cases.find((x) => x.id === id);
    return c ? caseLabel(c) : String(id);
  };
  switch (e.action) {
    case 'sample-update-loaded':
      return 'Loaded with the sample.';
    case 'update-created':
      return 'Created the update.';
    case 'revision-saved': {
      const edits = Object.entries((d.edits ?? {}) as Record<string, number>).map(([k, v]) => {
        const p = catalog.parameters.find((x) => x.key === k);
        return `${p?.label ?? k} ${withUnit(v, p?.unit)}`;
      });
      if (d.onto) return `Saved revision ${d.revision}: the same change on the newest approved software, ${d.onto}.`;
      return `Saved revision ${d.revision}: ${edits.join(', ')}.`;
    }
    case 'tasks-confirmed': {
      const counts = OUTCOMES.map(([key, words]) => [list(d.outcomes).filter((o) => String(o).endsWith(`:${key}`)).length, words] as const);
      return `Confirmed re-test tasks: ${counts.filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}`).join(', ') || 'none needed'}.`;
    }
    case 'results-added': {
      const runs = list(d.runs);
      const failed = runs.filter((r) => list(r.failedChecks).length > 0);
      const confirmed = Array.isArray(d.softwareConfirmed) ? d.softwareConfirmed.map(String) : [];
      return `Added ${several(runs.length, 'result', 'results')} (${runs.slice(0, 4).map((r) => r.ref).join(', ')}${runs.length > 4 ? ', …' : ''})${failed.length > 0 ? `, ${failed.length} failed: ${failed.slice(0, 3).map((r) => label(r.caseId)).join('; ')}` : ''}.${confirmed.length > 0 ? ` Confirmed the software of ${confirmed.join(', ')}, whose timing fits other software better.` : ''}`;
    }
    case 'resolution-recorded':
      return `Recorded why ${d.ref ?? e.subject} failed: ${d.kind === 'setup-fault' ? 'test-setup fault' : 'another cause'}.`;
    case 'assumption-added': {
      const p = catalog.parameters.find((x) => x.key === d.parameter);
      return `Added assumption ${e.subject}: ${p?.label ?? d.parameter} ${d.lo}–${d.hi}${p?.unit ? ` ${p.unit}` : ''}.`;
    }
    case 'assumption-withdrawn':
      return `Withdrew ${e.subject.startsWith('VS-') ? '' : 'assumption '}${e.subject}: ${d.reason}`;
    case 'version-stated': {
      const c = catalog.components.find((x) => x.key === d.component);
      return `Stated that ${(c?.label ?? String(d.component)).toLowerCase()} ${d.to} changes nothing else in braking (${e.subject}).`;
    }
    case 'pace-set':
      return `Set the pace on the track: ${several(Number(d.runsPerDay), 'run', 'runs')} a day, ${several(Number(d.daysAfter), 'working day', 'working days')} after the last run.`;
    case 'assessment-saved':
      return `Saved assessment ${e.subject} for revision ${d.revision}.`;
    case 'assessment-signed':
      return `${d.decision === 'objected' ? 'Objected to' : 'Signed'} assessment ${e.subject} as the second person.`;
    case 'assessment-posted':
      return `Posted assessment ${e.subject} to Jira.`;
    case 'dossier-attached':
      return `Attached the dossier of ${e.subject} to the Jira work item.`;
    case 'assessment-attached':
      return `Attached assessment ${e.subject} to the Jira work item as a file.`;
    default:
      return `${e.action.replace(/-/g, ' ')}.`;
  }
}

export function toHistory(entries: HistoryEntry[], catalog: Catalog): HistoryLine[] {
  return entries.map((e) => {
    const iso = new Date(e.atMs).toISOString();
    return { at: `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`, actor: e.actor, text: sentence(e, catalog) };
  });
}
