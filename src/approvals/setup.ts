// Setting up your own approval from what a validation team has at hand: a few facts,
// a table of software values and the table of approval test runs. Everything is checked
// before anything is stored, and a stored approval never changes.

import { evaluateUpdate } from '../engine/evaluate';
import { caseLabel, casesFor, regulationOf, type Regulation } from '../engine/regulation';
import { AEB, type Build, type ComponentDef, type MeasuredAs, type ParamValue, type TestGroup, type VehicleCategory } from '../engine/types';
import { parseRunRows } from '../evidence/run-row';
import { isRealDate, parseTable, type TableRow } from '../evidence/table';
import { createIssueOnce, type CreateOnceDeps } from '../jira/create-once';
import { approvalIssueBody } from '../jira/issues';
import type { IssuePlan } from '../jira/preflight';
import { catalogInput, type Catalog, type CatalogParameter } from './catalog';

export const SOFTWARE_COLUMNS = [
  'key',
  'kind',
  'label',
  'unit',
  'value',
  'affects',
  'lowest',
  'highest',
  'step',
  'limits_speed',
  'meaning',
  'declared_by',
  'declared_on',
  'basis',
  'also_serves',
  'measured_as',
] as const;
type Column = (typeof SOFTWARE_COLUMNS)[number];

const OPTIONAL: Column[] = ['unit', 'lowest', 'highest', 'step', 'limits_speed', 'meaning', 'declared_by', 'declared_on', 'basis', 'also_serves', 'measured_as'];

export interface ApprovalDraft {
  name: string;
  /** The approval number on the certificate, if it may be stored here. */
  approvalNumber: string;
  category: VehicleCategory;
  /** The highest speed the vehicle can go, km/h. Only trucks and buses need it. */
  maxSpeed?: string;
  /** Whether a truck or bus was tested with the driver only as well. */
  runningOrder?: boolean;
  groups: TestGroup[];
  vehicleVariant: string;
  testPlanRevision: string;
  rxswin: string;
  /** Name of the approved software, as the runs give it in their build column. */
  build: string;
  software: string;
  runs: string;
}

export interface ApprovalCheck {
  cases: number;
  runs: number;
  /** Cases whose approval evidence is complete: two passing runs inside the conditions. */
  complete: number;
  /** What a reviewer should know before saving. None of it blocks. */
  warnings: string[];
}

export type CheckedApproval = { ok: true; catalog: Catalog; check: ApprovalCheck } | { ok: false; errors: string[] };

const MEASURED: Record<string, MeasuredAs | undefined> = { brake_start: 'brake-start', warning: 'warning' };

export const CATEGORIES: VehicleCategory[] = ['M1', 'N1', 'heavy', 'light-other', 'light-hydraulic', 'light-derived'];

const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
const BUILD = /^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/;
export const VERSION = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,39}$/;
const UPDATE_BUILD = /^U-\d{3,5}-b\d+$/;

const words = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A slider step that divides a range into 20 to 50 round steps. */
export function roundStep(lo: number, hi: number): number {
  const rough = (hi - lo) / 20;
  const scale = 10 ** Math.floor(Math.log10(rough));
  const unit = [5, 2, 1].find((u) => u * scale <= rough * (1 + 1e-9)) ?? 1;
  return Number((unit * scale).toPrecision(1));
}

/** "yes", "no", or the test groups an item affects, such as "pedestrian; bicycle". */
function influencesOf(text: string, all: readonly TestGroup[]): string[] | null {
  const t = text.toLowerCase();
  if (t === 'yes') return [AEB];
  if (t === 'no') return [];
  const named = t.split(/[;/+ ]+/).filter(Boolean);
  const groups = all.filter((g) => named.includes(g) || named.includes(`${g}s`));
  if (named.length === 0 || groups.length !== named.length) return null;
  return groups.length === all.length ? [AEB] : groups.map((g) => `${AEB}.${g}`);
}

/** "R79; UN R13-H" as names in one spelling. Null when a part does not look like a regulation. */
function regulationsOf(text: string, own: string): string[] | null {
  const names = text.split(/[;|]+/).map((n) => n.trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (names.length > 12 || names.some((n) => !/^[A-Za-z0-9][A-Za-z0-9 ./()-]{1,39}$/.test(n))) return null;
  return [...new Set(names.map((n) => n.replace(/^(?:UN(?:ECE)?\s*)?(?:R|Regulation No\.?)\s*(\d+(?:-[A-Z])?)$/i, (_, no: string) => `UN R${no.toUpperCase()}`)))].filter((n) => n !== own);
}

type Item =
  | { kind: 'value'; def: CatalogParameter; value: ParamValue }
  | { kind: 'component'; def: ComponentDef; value: string };

function parseItem(row: TableRow<Column>, today: string, regulation: Regulation): { ok: true; item: Item } | { ok: false; errors: string[] } {
  const v = row.value;
  const errors: string[] = [];
  const number = (c: Column): number | null => {
    const n = v(c) === '' ? NaN : Number(v(c));
    if (Number.isFinite(n)) return n;
    errors.push(`${c}: expected a number, got "${v(c)}".`);
    return null;
  };

  const key = v('key');
  if (!KEY.test(key)) errors.push('key: use 2 to 64 letters, digits, dots, dashes or underscores.');
  const kind = v('kind').toLowerCase();
  if (kind !== 'value' && kind !== 'component') errors.push(`kind: expected value or component, got "${v('kind')}".`);
  const label = v('label');
  if (!label || label.length > 60) errors.push('label: required, at most 60 characters.');
  const unit = v('unit').slice(0, 12);

  const influences = influencesOf(v('affects'), regulation.groups);
  if (!influences) errors.push(`affects: expected yes, no, or the test groups ${regulation.groups.join(', ')}, got "${v('affects')}".`);
  const everything = influences?.includes(AEB) ?? true;
  // Saying that something does not matter hides an impact if it is wrong, so it needs a name behind it.
  const by = v('declared_by').slice(0, 120);
  const date = v('declared_on');
  const basis = v('basis').slice(0, 500);
  if (influences && !everything) {
    if (!by) errors.push('declared_by: say who declared that it does not affect every braking test.');
    if (!isRealDate(date) || date > today) errors.push('declared_on: give the date of that declaration as YYYY-MM-DD, not in the future.');
    if (basis.length < 5) errors.push('basis: say what that declaration rests on.');
  }
  const regulations = regulationsOf(v('also_serves'), regulation.name);
  if (!regulations) errors.push(`also_serves: expected regulations such as "R79; R13-H", got "${v('also_serves')}".`);
  const common = {
    key,
    label,
    influences: influences ?? [AEB],
    ...(!everything && { declaration: { by, date, basis } }),
    ...(regulations && regulations.length > 0 && { regulations }),
  };

  const asked = v('measured_as').toLowerCase().replace('-', '_');
  const measuredAs = MEASURED[asked];
  if (asked && !measuredAs) errors.push(`measured_as: expected brake_start or warning, got "${v('measured_as')}".`);

  const raw = v('value');
  if (kind === 'component') {
    if (measuredAs) errors.push('measured_as: only a value can be measured, not a component.');
    if (!VERSION.test(raw)) errors.push('value: a component needs a version such as 4.1.0, without spaces.');
    return errors.length > 0 ? { ok: false, errors } : { ok: true, item: { kind: 'component', def: common, value: raw } };
  }

  if (!raw || raw.length > 60) errors.push('value: required, at most 60 characters.');
  const n = raw === '' ? NaN : Number(raw);
  const numeric = Number.isFinite(n);
  const limits = v('limits_speed').toLowerCase();
  if (limits && limits !== 'yes' && limits !== 'no') errors.push(`limits_speed: expected yes or no, got "${v('limits_speed')}".`);

  if (measuredAs && (!numeric || unit !== 's')) errors.push('measured_as: only a time before impact, in s, can be measured this way.');

  let tryable: CatalogParameter['tryable'];
  if (numeric && influences && influences.length > 0) {
    const lo = number('lowest');
    const hi = number('highest');
    if (lo !== null && hi !== null) {
      if (lo >= hi) errors.push('lowest: must be below highest.');
      else if (n < lo || n > hi) errors.push(`value: ${n} lies outside lowest and highest.`);
      else {
        const step = v('step') === '' ? roundStep(lo, hi) : number('step');
        if (step !== null && (step <= 0 || step > hi - lo)) errors.push('step: must be above 0 and smaller than the range.');
        tryable = { lo, hi, step: step ?? roundStep(lo, hi), meaning: v('meaning').slice(0, 160) || label.toLowerCase() };
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    item: {
      kind: 'value',
      def: { ...common, unit, ...(limits === 'yes' && { boundsActivation: true }), ...(tryable && { tryable }), ...(measuredAs && { measuredAs }) },
      value: numeric ? n : raw,
    },
  };
}

/** Checks a draft completely. `id` is the approval's own, or a placeholder while only checking. */
export function checkApproval(input: unknown, today: string, id = 'A-0'): CheckedApproval {
  const d = (input ?? {}) as Partial<Record<keyof ApprovalDraft, unknown>>;
  const errors: string[] = [];

  const name = words(d.name, 120);
  if (name.length < 3) errors.push('Give the approval a name of at least 3 characters.');
  const category = CATEGORIES.find((c) => c === d.category) ?? null;
  if (!category) errors.push('Choose the vehicle category.');
  const regulation = regulationOf(category ?? 'M1');
  const heavy = regulation.name === 'UN R131';
  const maxSpeed = heavy ? Number(words(d.maxSpeed, 5) || NaN) : undefined;
  if (maxSpeed !== undefined && !(Number.isInteger(maxSpeed) && maxSpeed >= 50 && maxSpeed <= 130)) {
    errors.push('Give the highest speed of the vehicle in km/h, a whole number from 50 to 130. The tests of UN R131 end there.');
  }
  const groups = regulation.groups.filter((g) => Array.isArray(d.groups) && d.groups.includes(g));
  if (groups.length === 0) errors.push('Choose at least one test group.');
  const vehicleVariant = words(d.vehicleVariant, 128);
  if (!vehicleVariant) errors.push('Give the vehicle variant, as the test runs name it.');
  const testPlanRevision = words(d.testPlanRevision, 64);
  if (!testPlanRevision) errors.push('Give the test-plan revision, as the test runs name it.');
  const rxswin = words(d.rxswin, 128);
  if (!rxswin) errors.push('Give the RXSWIN of the approved software, or write "none".');
  const buildName = words(d.build, 60);
  if (!BUILD.test(buildName) || UPDATE_BUILD.test(buildName)) {
    errors.push('Name the approved software with 2 to 40 letters, digits, dots, dashes or underscores, as the test runs name it.');
  }

  const table = parseTable(words(d.software, 60_000), SOFTWARE_COLUMNS, {
    max: 80,
    empty: 'Paste the table of software values.',
    optional: OPTIONAL,
  });
  const items: Item[] = [];
  if (!table.ok) errors.push(...table.errors.map((e) => `Software values: ${e}`));
  else {
    const keys = new Set<string>();
    for (const row of table.rows) {
      const parsed = parseItem(row, today, regulation);
      if (!parsed.ok) {
        errors.push(...parsed.errors.map((e) => `Software values, row ${row.line}, ${e}`));
        continue;
      }
      const { key } = parsed.item.def;
      if (keys.has(key)) errors.push(`Software values, row ${row.line}, key: ${key} is there twice.`);
      keys.add(key);
      items.push(parsed.item);
    }
    if (errors.length === 0 && !items.some((i) => i.def.influences === null || i.def.influences.length > 0)) {
      errors.push('Software values: at least one value or component must affect braking.');
    }
  }
  if (errors.length > 0 || !category) return { ok: false, errors };

  const values = items.filter((i) => i.kind === 'value');
  const components = items.filter((i) => i.kind === 'component');
  const baseline: Build = {
    id: buildName,
    seq: 1,
    lineage: id,
    rxswin,
    parameters: Object.fromEntries(values.map((i) => [i.def.key, i.value])),
    components: Object.fromEntries(components.map((i) => [i.def.key, i.value])),
  };
  const cases = casesFor(category, groups, { maxSpeed, runningOrder: d.runningOrder === true });
  const parsed = parseRunRows(words(d.runs, 200_000), { cases, builds: [baseline], today });
  if (!parsed.ok) return { ok: false, errors: parsed.errors.map((e) => `Test runs: ${e}`) };

  const catalog: Catalog = {
    approval: {
      id,
      name,
      regulation: regulation.name,
      series: regulation.series,
      supplement: regulation.supplement,
      sourceRef: regulation.sourceRef,
      vehicleVariant,
      testPlanRevision,
      baselineLineage: id,
      rxswin,
      cases,
      ...(maxSpeed !== undefined && { maxDesignSpeed: maxSpeed }),
      ...(words(d.approvalNumber, 64) && { approvalNumber: words(d.approvalNumber, 64) }),
    },
    parameters: values.map((i) => i.def),
    components: components.map((i) => i.def),
    baseline,
    builds: [baseline],
    runs: parsed.runs,
    assumptions: [],
    version: `${id}-1`,
  };
  return { ok: true, catalog, check: summarize(catalog) };
}

/** How complete the approval's own evidence is, judged by the same rule as every update. */
function summarize(catalog: Catalog): ApprovalCheck {
  const { baseline, approval, runs } = catalog;
  const unchanged = { revision: 1, buildId: baseline.id, buildSeq: baseline.seq, parameters: baseline.parameters, components: baseline.components };
  const result = evaluateUpdate(catalogInput(catalog, 'check', unchanged));
  const label = new Map(approval.cases.map((c) => [c.id, caseLabel(c)]));
  const open = result.cases.filter((c) => c.state !== 'carried-forward');
  const aside = result.cases.flatMap((c) => c.history);
  const named = (ids: string[]) => ids.slice(0, 6).join('; ') + (ids.length > 6 ? `; and ${ids.length - 6} more` : '');
  return {
    cases: approval.cases.length,
    runs: runs.length,
    complete: approval.cases.length - open.length,
    warnings: [
      ...(open.length > 0
        ? [`No accepted pair of runs for ${open.length === 1 ? 'one test' : `${open.length} tests`}: ${named(open.map((c) => label.get(c.caseId)!))}.`]
        : []),
      ...(aside.length > 0
        ? [
            `${aside.length === 1 ? 'One run does' : `${aside.length} runs do`} not count, because the variant, the test plan or the measured setup does not fit: ${named(aside.map((h) => runs.find((r) => r.id === h.id)!.source.ref))}.`,
          ]
        : []),
    ],
  };
}

export type CreateApprovalOutcome =
  | { ok: true; approvalId: string; issueKey: string; check: ApprovalCheck }
  | { ok: false; errors: string[]; pending?: string };

export async function createApproval(
  deps: CreateOnceDeps & { actor: string },
  plan: IssuePlan,
  draft: unknown,
  today: string,
  retryOf: string | null,
): Promise<CreateApprovalOutcome> {
  const { store } = deps;
  const first = checkApproval(draft, today);
  if (!first.ok) return first;

  const approvalId = retryOf ?? `A-${await store.nextSeq('approval')}`;
  const existing = await store.getApproval(approvalId);
  if (existing) return { ok: true, approvalId, issueKey: existing.issueKey, check: summarize(existing.catalog) };
  const checked = checkApproval(draft, today, approvalId);
  if (!checked.ok) return checked;
  const { catalog, check } = checked;

  const created = await createIssueOnce(deps, {
    subject: `approval:${approvalId}`,
    projectId: plan.projectId,
    body: () => approvalIssueBody(plan, { approvalId, catalog, check }),
  });
  if (created.state === 'pending-resolution') {
    return { ok: false, pending: approvalId, errors: [`Jira has not confirmed ${approvalId} yet. Try again in a minute; nothing is created twice.`] };
  }
  await store.insertApproval({
    id: approvalId,
    name: catalog.approval.name,
    issueId: created.issue.id,
    issueKey: created.issue.key,
    catalog,
    createdBy: deps.actor,
    createdMs: deps.nowMs(),
  });
  await store.audit(
    { actor: deps.actor, action: 'approval-created', subject: approvalId, detail: { issueKey: created.issue.key, cases: check.cases, runs: check.runs } },
    deps.nowMs(),
  );
  return { ok: true, approvalId, issueKey: created.issue.key, check };
}
