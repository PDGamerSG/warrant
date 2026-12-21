// Reads a software change out of plain text, such as the description of a Jira work item.
// It finds the approval's own braking values and components by name and takes the new value
// only where the text leaves no doubt. Everything else is listed as unclear, never guessed.

import type { Catalog, CatalogParameter } from '../approvals/catalog';
import { VERSION } from '../approvals/setup';
import { influencesGroup } from '../engine/evaluate';
import { ALL_GROUPS } from '../engine/regulation';
import type { ComponentDef, ParamValue } from '../engine/types';
import { parseEdits } from '../view/edits';
import { withUnit } from '../view/format';

export interface FoundChange {
  kind: 'parameter' | 'component';
  key: string;
  label: string;
  /** Empty for a component. */
  unit: string;
  approved: ParamValue | null;
  to: ParamValue;
  /** The sentence the value was taken from. */
  quote: string;
  /** Set when that sentence is in a comment, not in the title or the description. */
  inComment?: true;
}

export interface UnclearChange {
  label: string;
  why: string;
  quote: string;
}

export interface ReadChange {
  changes: FoundChange[];
  unclear: UnclearChange[];
  warnings: string[];
  /** How many of the changes start, in the text, from another value than the approved one. */
  startElsewhere: number;
}

type Names = Pick<Catalog, 'parameters' | 'components' | 'baseline'>;
type Item = { kind: 'parameter'; def: CatalogParameter } | { kind: 'component'; def: ComponentDef };

/** Other words people use for a value, by key. */
const ALIASES: Record<string, string[]> = {
  'aeb.ttc_brake_s': ['brak(?:e|ing) threshold', 'ttc threshold', 'time[- ]to[- ]collision threshold', 'ttc'],
  'aeb.warn_lead_s': ['warning lead(?: time)?', 'lead time of the warning'],
  'aeb.max_speed_kph': ['(?:highest|max(?:imum)?|top) active speed', 'max(?:imum)? activation speed'],
};

/** The same names in plain words, for a search in Jira. */
const SEARCHED: Record<string, string[]> = {
  'aeb.ttc_brake_s': ['braking threshold', 'TTC threshold', 'time to collision threshold'],
  'aeb.warn_lead_s': ['warning lead'],
  'aeb.max_speed_kph': ['active speed', 'activation speed'],
};

const affectsBraking = (def: { influences: string[] | null }) => ALL_GROUPS.some((g) => influencesGroup(def.influences, g));

/** What a text has to contain to be worth reading: the values that can be tried and the components, by name. */
export function namesToSearch(catalogs: ReadonlyArray<Pick<Catalog, 'parameters' | 'components'>>): string[] {
  const names = catalogs.flatMap((c) =>
    [...c.parameters.filter((p) => p.tryable), ...c.components.filter(affectsBraking)].flatMap((d) => [d.label.split(',')[0]!, d.key, ...(SEARCHED[d.key] ?? [])]),
  );
  return [...new Set(names.map((n) => n.replace(/[^A-Za-z0-9 ._-]+/g, ' ').trim().toLowerCase()).filter((n) => n.length > 2))].slice(0, 40);
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');

/** Ways to write a name. "Brake threshold, crossing" is also "crossing brake threshold" or "brake threshold for crossing targets". */
function spellings(def: { key: string; label: string }): string[] {
  const [head, ...rest] = def.label.split(/,\s*/);
  const tail = rest.join(', ');
  const part = escaped(tail.replace(/s$/, ''));
  const both = tail
    ? [`${escaped(head!)}[,\\s(]+(?:(?:for|on|at|with)\\s+)?(?:the\\s+)?${part}(?:s|\\b)(?:\\s+targets?)?`, `${part}s?[-\\s]+(?:target[-\\s]+)?${escaped(head!)}`]
    : [];
  return [escaped(def.key), escaped(def.label), ...both, ...(ALIASES[def.key] ?? [])];
}

interface Mention {
  start: number;
  end: number;
  /** Several when the words fit more than one item. */
  items: Item[];
  words: string;
}

function mentionsIn(sentence: string, items: Item[]): Mention[] {
  const all: Mention[] = [];
  const add = (pattern: string, matching: Item[]) => {
    for (const m of sentence.matchAll(new RegExp(`(?<![\\w.])(?:${pattern})(?![\\w]|\\.\\w)`, 'gi'))) {
      all.push({ start: m.index, end: m.index + m[0].length, items: matching, words: m[0] });
    }
  };
  for (const item of items) for (const spelling of spellings(item.def)) add(spelling, [item]);
  // "Brake threshold" alone, where the approval has one for cars and one for crossing targets.
  const heads = new Map<string, Item[]>();
  for (const item of items) {
    const head = item.def.label.split(',')[0]!;
    if (head !== item.def.label) heads.set(head, [...(heads.get(head) ?? []), item]);
  }
  for (const [head, matching] of heads) add(escaped(head), matching);

  const taken: Mention[] = [];
  for (const m of all.sort((a, b) => b.end - b.start - (a.end - a.start))) {
    if (!taken.some((t) => m.start < t.end && t.start < m.end)) taken.push(m);
  }
  return taken.sort((a, b) => a.start - b.start);
}

type Value = { value: ParamValue; from?: ParamValue } | { unchanged: true } | { why: string } | null;

const NUMBER = /(?<![\w.-])(\d+(?:\.\d+)?)(?![\w-]*\d|\.\d)(?:\s*(ms|milliseconds?|seconds?|secs?|s|km\/h|kph|kmh)(?![A-Za-z]))?/gi;
const SECONDS = /^s/i;
const MILLISECONDS = /^m/i;

/** What stands before a number without a unit when it is meant as the value: nothing, a sign, or a word such as "to". */
const LEADS_TO_VALUE = /(?:^|[=:|(,]|\b(?:to|from|is|be|becomes?|was|of|than|as|and|or|between|now|currently))\s*$/i;
/** What follows a number that counts something else. */
const COUNTS_OTHERS = /^\s*(?:%|[a-z])/i;

/** The numbers of a text that can be this value, in its own unit. A bare number needs words that make it one. */
function numbersFor(text: string, unit: string): number[] {
  return [...text.matchAll(NUMBER)].flatMap((m): number[] => {
    const [n, given] = [Number(m[1]), m[2]];
    if (!given) {
      const after = text.slice(m.index + m[0].length);
      const connected = LEADS_TO_VALUE.test(text.slice(0, m.index)) && (!COUNTS_OTHERS.test(after) || /^\s*(?:to|and|or|instead|was|previously|rather|as|for|in|on|at|from|now|today|is)\b/i.test(after));
      return connected ? [n] : [];
    }
    if (unit === 's' && MILLISECONDS.test(given)) return [Number((n / 1000).toFixed(6))];
    return (unit === 's' ? SECONDS.test(given) : unit === 'km/h' ? /^k/i.test(given) : given === unit) ? [n] : [];
  });
}

const versionsIn = (text: string): string[] => [...text.matchAll(/(?<![\w.-])v?(\d+(?:\.\d+)+)(?![\w.]*\d)/gi)].map((m) => m[1]!);

const SEVERAL = 'The text gives several values.';

const NEGATED = /\b(?:not|never|no|cannot|without|avoid|don't|doesn't|won't|can't|mustn't|shouldn't)\b/i;
const STAYS = /\b(?:keeps?|stays?|remains?|unchanged|untouched)\b/i;
const LIMIT = /(?:\b(?:below|above|under|over|least|most|less than|more than|lower than|higher than|greater than|up to|minimum(?: of)?|maximum(?: of)?|within|around|about|approximately|roughly|nearly|almost)|[<>\u2264\u2265~])\s*$/i;
const TURNED_DOWN = 'The text says that this value is not wanted.';
const NOT_WANTED = /\b(?:reject(?:ed)?|declined|cancell?ed|withdrawn|abandoned|turned down|postponed)\b|\b(?:is|was|would be|seems?)\s+(?:far\s+|much\s+)?(?:too|not)\b/i;

const PARTS = /[,;]|\b(?:so|therefore|because|but)\b/i;
const firstNumber = (words: string): number => /(?<![\w.-])\d/.exec(words)?.index ?? words.length;

/** The words that say what happens to a value: around its name, and up to the first number, each within its part of the sentence. */
function saidOf(before: string, after: string): { around: string; lead: string } {
  const all = `${before} ${after}`;
  return {
    around: `${before.split(PARTS).at(-1)} ${after.slice(0, firstNumber(after)).split(PARTS)[0]}`,
    lead: all.slice(0, firstNumber(all)).split(PARTS).at(-1)!,
  };
}

/** Why a value that was found is not the new one after all. Null when nothing speaks against it. */
function objection(before: string, after: string): string | null {
  const { around, lead } = saidOf(before, after);
  if (LIMIT.test(lead)) return 'The text gives a limit or a rough value, not the new value.';
  if (NOT_WANTED.test(`${before} ${after}`)) return TURNED_DOWN;
  if (NEGATED.test(lead) || NEGATED.test(around)) return 'The sentence says what should not happen, not the new value.';
  return STAYS.test(lead) || STAYS.test(around) ? 'The sentence says that it stays as it is.' : null;
}

/** Whether a name without a value is only there to say that nothing happens to it. */
const isLeftAlone = (before: string, after: string): boolean => {
  const { around } = saidOf(before, after);
  return NEGATED.test(around) || STAYS.test(around);
};

/** Driving a request is limited to. The approval tests know no such limit. */
const ONLY_WHERE = /\b(?:in|on|at|during|for)\s+(?:the\s+)?(city traffic|cities|urban (?:areas?|traffic)|motorways?|highways?|night|rain|snow|winter|wet roads?|tunnels?|low speeds?|high speeds?)\b/i;

/** The new value among the ones a text names. The approved one only says where the change starts. */
function newValue<T extends ParamValue>(text: string, approved: ParamValue | null, valuesIn: (text: string) => T[]): Value {
  const absolute = text.replace(/\bby\s+(?:about\s+)?\d+(?:\.\d+)?\s*(?:ms|s|km\/h|kph|%)?/gi, ' ');
  const values = valuesIn(absolute);
  if (values.length === 0) return valuesIn(text).length > 0 ? { why: 'The text gives a difference, not the new value.' } : null;
  if (/\b(?:between|range)\b/i.test(absolute) && values.length > 1) return { why: SEVERAL };

  const fromTo = /\bfrom\b(.+?)\bto\b(.+)/i.exec(absolute) ?? /^([^A-Za-z]*\d[^A-Za-z]*(?:ms|s|km\/h|kph)?\s*)\bto\b(.+)/i.exec(absolute.trim());
  if (fromTo) {
    const [from, to] = [valuesIn(fromTo[1]!), valuesIn(fromTo[2]!)];
    if (from.length === 1 && to.length === 1) return to[0] === approved ? { unchanged: true } : { value: to[0]!, from: from[0]! };
  }
  const instead = /(.+?)(?:\binstead of\b|\bwas\b|\bpreviously\b|\brather than\b)(.+)/i.exec(absolute);
  if (instead) {
    const [to, from] = [valuesIn(instead[1]!), valuesIn(instead[2]!)];
    if (from.length === 1 && to.length === 1) return to[0] === approved ? { unchanged: true } : { value: to[0]!, from: from[0]! };
  }
  const others = [...new Set(values)].filter((v) => v !== approved);
  if (others.length === 0) return { unchanged: true };
  return others.length === 1 ? { value: others[0]! } : { why: SEVERAL };
}

/** Arrows as "to" and decimal commas as points, for matching. Quotes keep the original text. */
const plain = (text: string) => text.replace(/\s*(?:→|➔|⇒|-+>|=+>)\s*/g, ' to ').replace(/(?<![\d,])(\d+),(\d{1,2})(?![\d,])/g, '$1.$2');

const joined = (names: string[]) => `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** For reading many work items: a component that no braking test depends on is worth a question only when its version is given. */
export function readForBraking(text: string, catalog: Names): ReadChange {
  const read = readChange(text, catalog);
  const unrelated = new Set([...catalog.parameters, ...catalog.components].filter((d) => !affectsBraking(d)).map((d) => d.label));
  return { ...read, unclear: read.unclear.filter((u) => !unrelated.has(u.label)) };
}

export function readChange(text: string, catalog: Names): ReadChange {
  const items: Item[] = [
    ...catalog.parameters.filter((p) => p.tryable).map((def): Item => ({ kind: 'parameter', def })),
    ...catalog.components.map((def): Item => ({ kind: 'component', def })),
  ];
  const seen = new Map<Item, Array<{ value: Value; quote: string }>>();
  const unclear: UnclearChange[] = [];
  /** Mentions whose words fit several items, such as "brake threshold" where cars and crossing targets have one each. */
  const fitsSeveral: Array<{ items: Item[]; valued: boolean; unclear: UnclearChange }> = [];

  for (const raw of text.split(/\n|;|\.(?=\s|$)/)) {
    const quote = raw.trim().slice(0, 240);
    const sentence = plain(raw);
    const mentions = mentionsIn(sentence, items);
    mentions.forEach((m, i) => {
      if (m.items.length > 1) {
        const rest = sentence.slice(m.end, mentions[i + 1]?.start);
        const valued = m.items.some((x) => (x.kind === 'parameter' ? numbersFor(rest, x.def.unit) : versionsIn(rest)).length > 0);
        fitsSeveral.push({ items: m.items, valued, unclear: { label: m.words, why: `This fits ${joined(m.items.map((x) => x.def.label))}.`, quote } });
        return;
      }
      const item = m.items[0]!;
      const { def } = item;
      const approved = (item.kind === 'parameter' ? catalog.baseline.parameters[def.key] : catalog.baseline.components[def.key]) ?? null;
      const valuesIn = item.kind === 'parameter' ? (t: string) => numbersFor(t, item.def.unit) : versionsIn;
      const after = sentence.slice(m.end, mentions[i + 1]?.start);
      const read = newValue<ParamValue>(after, approved, valuesIn) ?? (mentions.length === 1 ? newValue<ParamValue>(sentence.slice(0, m.start), approved, valuesIn) : null);
      // Without the name itself: "maximum active speed" sets no maximum.
      const before = sentence.slice(mentions[i - 1]?.end ?? 0, m.start);
      const against = read && 'value' in read ? objection(before, after) : null;
      const value: Value = against ? { why: against } : !read && isLeftAlone(before, after) ? { unchanged: true } : read;
      seen.set(item, [...(seen.get(item) ?? []), { value, quote }]);
    });
  }

  const changes: FoundChange[] = [];
  const warnings: string[] = [];
  let startElsewhere = 0;
  for (const [item, uses] of seen) {
    const { kind, def } = item;
    const { key, label } = def;
    const unit = item.kind === 'parameter' ? item.def.unit : undefined;
    const approved = (kind === 'parameter' ? catalog.baseline.parameters[key] : catalog.baseline.components[key]) ?? null;
    const doubtful = uses.find((u) => u.value && 'why' in u.value);
    const given = uses.filter((u): u is { value: { value: ParamValue; from?: ParamValue }; quote: string } => u.value !== null && 'value' in u.value);
    const [first] = given;
    if (doubtful) unclear.push({ label, why: (doubtful.value as { why: string }).why, quote: doubtful.quote });
    else if (new Set(given.map((u) => u.value.value)).size > 1) unclear.push({ label, why: SEVERAL, quote: first!.quote });
    else if (!first) {
      if (uses.every((u) => u.value === null)) unclear.push({ label, why: `The text gives no ${kind === 'parameter' ? 'value' : 'version'}.`, quote: uses[0]!.quote });
    } else {
      const to = first.value.value;
      const checked = kind === 'parameter' ? parseEdits({ [key]: to }, catalog.parameters) : { ok: VERSION.test(String(to)), error: 'This is not a version Warrant can read.' };
      if (!checked.ok) {
        unclear.push({ label, why: 'error' in checked ? checked.error : '', quote: first.quote });
        continue;
      }
      changes.push({ kind, key, label, unit: unit ?? '', approved, to, quote: first.quote });
      const from = given.map((u) => u.value.from).find((v) => v !== undefined && v !== approved);
      if (from !== undefined) {
        startElsewhere += 1;
        warnings.push(`The request says ${label} is ${withUnit(from, unit)} today. The approved software has ${withUnit(approved, unit)}.`);
      }
    }
  }
  // A title such as "Lower the brake threshold" is settled by the sentence that says which one, and to what.
  const settled = new Set(changes.map((c) => c.key));
  const open = fitsSeveral.filter((f) => f.valued || !f.items.some((x) => settled.has(x.def.key))).map((f) => f.unclear);
  unclear.unshift(...new Map(open.map((u) => [`${u.label.toLowerCase()} ${u.why}`, u])).values());
  const title = text.split('\n')[0]!;
  const where = changes.map((c) => ONLY_WHERE.exec(c.quote)?.[1] ?? ONLY_WHERE.exec(title)?.[1]).find((w) => w !== undefined);
  if (where) warnings.push(`The text speaks of ${where.toLowerCase()}. The answer is for a change that always applies.`);
  return { changes, unclear, warnings, startElsewhere };
}

/** What people wrote on a work item. */
export interface IssueWords {
  summary: string;
  /** The description. */
  text: string;
  /** Oldest first. */
  comments: readonly string[];
}

/**
 * Reads a work item with the discussion below it. The description says what is asked for. A
 * comment can settle a value it left open; where a later one says something else, nobody can
 * tell which is meant, so it is asked.
 */
export function readWithComments({ summary, text, comments }: IssueWords, catalog: Names, reader: typeof readChange = readChange): ReadChange {
  const read = reader(`${summary}\n${text}`, catalog);
  /** The last word on each value in the comments: a new value, or that it is not wanted. */
  const last = new Map<string, { change?: FoundChange; quote: string }>();
  for (const comment of comments) {
    const said = reader(comment, catalog);
    for (const change of said.changes) last.set(change.label, { change, quote: change.quote });
    for (const u of said.unclear) if (u.why === TURNED_DOWN) last.set(u.label, { quote: u.quote });
  }

  let { changes, unclear } = read;
  for (const [label, { change, quote }] of last) {
    const asked = read.changes.find((c) => c.label === label);
    const open = read.unclear.some((u) => u.label === label);
    if (change && asked?.to === change.to) continue;
    if (change && open) {
      unclear = unclear.filter((u) => u.label !== label);
      changes = [...changes, { ...change, inComment: true }];
      continue;
    }
    if (!asked && !change) continue;
    changes = changes.filter((c) => c.label !== label);
    const value = (c: FoundChange) => withUnit(c.to, c.unit || undefined);
    const why = !change ? 'A later comment says that this value is not wanted.' : asked ? `The description says ${value(asked)}, a later comment says ${value(change)}.` : `Only a comment speaks of it: ${value(change)}.`;
    unclear = [...unclear, { label, why, quote }];
  }
  return { ...read, changes, unclear };
}
