// Reads a software change out of plain text, such as the description of a Jira work item.
// It finds the approval's own braking values and components by name and takes the new value
// only where the text leaves no doubt. Everything else is listed as unclear, never guessed.

import type { Catalog } from '../approvals/catalog';
import { VERSION } from '../approvals/setup';
import { influencesGroup } from '../engine/evaluate';
import { ALL_GROUPS } from '../engine/regulation';
import type { ParamValue } from '../engine/types';
import { parseEdits } from '../view/edits';
import { withUnit } from '../view/format';
import { afterDifference, ANOTHER_WARNING, GAP, isAbout, looseNumbersFor, mentionsIn, NEGATED, numbersFor, plain, roleOf, searchedFor, sentencesOf, STAYS, versionsIn, withoutDifferences, type Item, type Names } from './change-words';
import { confirms, doubtInComment, doubtInText, isWithdrawn } from './doubts';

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
  /** Set when the text asks only for values the approved software has already. */
  already?: string[];
}

const affectsBraking = (def: { influences: string[] | null }) => ALL_GROUPS.some((g) => influencesGroup(def.influences, g));

const itemsOf = ({ parameters, components }: Pick<Catalog, 'parameters' | 'components'>): Item[] => [
  ...parameters.filter((p) => p.tryable).map((def): Item => ({ kind: 'parameter', def })),
  ...components.map((def): Item => ({ kind: 'component', def })),
];

/** A sentence that wants something. */
const ASKS = /\b(?:please|let's|change|set|raise|increase|lower|reduce|go to|should|shall|must|has to|have to|needs? to)\b/i;

/** What a text has to contain to be worth reading: the values that can be tried and the components, by name. */
export function namesToSearch(catalogs: ReadonlyArray<Pick<Catalog, 'parameters' | 'components'>>): string[] {
  const names = catalogs.flatMap((c) =>
    itemsOf(c)
      .filter((item) => item.kind === 'parameter' || affectsBraking(item.def))
      .flatMap((item) => [item.def.label.split(',')[0]!, item.def.key, ...searchedFor(item)]),
  );
  return [...new Set(names.map((n) => n.replace(/[^A-Za-z0-9 ._-]+/g, ' ').trim().toLowerCase()).filter((n) => n.length > 2))].slice(0, 40);
}

type Value = { value: ParamValue; from?: ParamValue; /** The sentence states it and wants nothing. */ stated?: true } | { unchanged: true; /** The text leaves it alone and asks for nothing. */ left?: true } | { why: string } | null;

/** The line of a form that holds the new value. */
const NEW_VALUE = /^\W*(?:requested|new|target|desired|wanted|proposed)(?:\s+(?:value|version|setting))?\s*[:=|]\s*/i;
const DIFFERENCE = 'The text gives a difference, not the new value.';
const SEVERAL = 'The text gives several values.';

const LIMIT = /(?:\b(?:below|above|under|over|least|most|max\.?|min\.?|no (?:more|less) than|less than|more than|lower than|higher than|greater than|(?<!\b(?:go|goes|moves?|raised?|increased?|changed?|extend(?:ed)?)\s)up to|minimum(?: of)?|maximum(?: of)?|within|around|about|approximately|roughly|nearly|almost)|[<>\u2264\u2265~])\s*$/i;
/** A sentence that reports what was driven asks for nothing. */
const REPORTED = /\b(?:tested|driven|drove|drives|validated|verified|measured|reliably)\b/i;
const PAST = /^\s*(?:was|were|had been|used to be)\b/i;
const ANOTHER = /\b(?:competitors?|predecessors?|rivals?|benchmark|(?:previous|last|old) (?:model|generation)|other (?:cars?|vehicles?|models?|brands?))\b/i;
const DESCRIBES = 'The text may only describe what the car does today.';
const TESTS = '(?:re-?)?(?:test|simulate|measure|check|verify|evaluate|investigate|analy[sz]e|examine|study|explore|try|document|compare|drive)';
/** A sentence that wants a value tried, not changed. */
const TEST_ORDER = new RegExp(`\\b(?:please|to|we|must|should|you|will)\\s+${TESTS}\\b|^\\W*${TESTS}\\b|\\btest (?:order|plan|request|series|matrix)\\b|\\b(?:simulation|HIL|SIL|bench) runs?\\b|\\b(?:HIL|SIL)\\b.*\\bwe (?:will |shall )?run\\b|^\\W*(?:simulation|study|trial|experiment|analysis|evaluation)s?\\b`, 'i');
const TO_TEST = 'The text asks for a test, not for a change.';
/** "Brake threshold: 1.1 s" is a request. A long sentence that wants nothing is a report. */
const isTerse = (sentence: string) => /[:=|]|\bto\b/i.test(sentence) || (sentence.match(/[A-Za-z]{2,}/g) ?? []).length <= 7;
const PLEASE_DO = /\b(?:please|kindly)\s+(?:integrate|install|implement|take|use|update|flash|put|apply|enter)\b/i;
const WISH = /\b(?:should|shall|must|ha(?:s|ve) to|need\w*|please|kindly|let|want\w*|would like|will|set|chang\w*|rais\w*|lower\w*|increas\w*|reduc\w*|make|enable|extend|allow|new|instead of|in place of|was)\b|\bfrom\b.+\bto\b/i;
/** Words for a vehicle that this approval is not about. */
function otherVehicles({ approval }: Names): RegExp {
  const own = `${approval?.name ?? ''} ${approval?.vehicleVariant ?? ''} ${approval?.cases[0]?.category ?? ''}`;
  const kinds = [['vans?', /\bvan\b|\bN1\b/i], ['trucks?|lorr(?:y|ies)|bus(?:es)?', /\btruck|\bbus|\b[NM][23]\b/i]] as const;
  const foreign = kinds.filter(([, is]) => !is.test(own)).map(([words]) => words);
  return new RegExp(`${ANOTHER.source}|\\b(?:${[...foreign, 'next platform', 'other platform'].join('|')})\\b`, 'i');
}

const OPEN = /\b(?:tbd|tbc|to be (?:defined|decided|determined|confirmed)|(?:still|value) open|not yet (?:decided|fixed|final|known)|no agreement|pending|awaiting|(?:in|under) (?:discussion|review))\b|\|\s*open\b/i;
const TURNED_DOWN = 'The text says that this value is not wanted.';
const NOT_WANTED = /\b(?:reject(?:ed)?|declined|cancell?ed|withdrawn|abandoned|turned down|postponed|skip(?:ped)?)\b|\bnobody\b.*\bfor it\b|\b(?:is|was|would be|seems?)\s+(?:far\s+|much\s+)?(?:too|not)\b/i;

/** Words that want something else than what was read: "and adjust the warning so that it fits". */
const MOVES = /\b(?:adjust|adapt|re-?tune|align|shift)\b/i;
const APART = /[,;]|\b(?:and|so|therefore|because|but|while)\b/i;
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
function objection(sentence: string, before: string, name: string, after: string, others: RegExp): string | null {
  const { around, lead } = saidOf(before, after);
  if (LIMIT.test(lead)) return 'The text gives a limit or a rough value, not the new value.';
  if (NOT_WANTED.test(`${before} ${after}`)) return TURNED_DOWN;
  if (/\bdefaults?\b/i.test(sentence)) return 'The text speaks of a default, not of the value for this vehicle.';
  if (PAST.test(after)) return 'The sentence says what it was, not the new value.';
  if (others.test(sentence)) return 'The sentence is about another vehicle.';
  if (REPORTED.test(`${around} ${name}`)) return 'The sentence reports a test, not a change.';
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

/** A value for some speeds or some targets only. An approval has one value for all of them. */
const ONLY_SOME = /\b(?:above|below|over|under|between)\s+\d+(?:\s*(?:-|to|and)\s*\d+)?\s*(?:km\/h|kph|kmh)|\b(?:for|on|with|against)\s+(?:the\s+)?(?:pedestrians?|cyclists?|bicycles?|bikes?|motorcycles?|(?:crossing|moving|stationary|parked|slower)\s+(?:cars?|vehicles?|targets?|pedestrians?|traffic))\b/i;
const FOR_SOME = 'The text limits it to some speeds or targets. The approval has one value for all of them.';

const OLD = /\b(?:from|old|current(?:ly)?|today|now|approved|before|so far|until now|not)\b/i;

/** The new value among the ones a text names. The approved one only says where the change starts. */
function newValue<T extends ParamValue>(text: string, approved: ParamValue | null, valuesIn: (text: string) => T[]): Value {
  const absolute = withoutDifferences(text);
  const values = valuesIn(absolute);
  if (values.length === 0) return absolute !== text ? { why: DIFFERENCE } : null;
  if ((values.length > 1 && /\b(?:between|range)\b/i.test(absolute)) || /\d\s*(?:ms|s|km\/h|kph)?\s*[\u2013\u2014/]\s*\d/.test(absolute)) return { why: SEVERAL };

  const fromTo = /\bfrom\b(.+?)\bto\b(.+)/i.exec(absolute) ?? /^([^A-Za-z]*\d[^A-Za-z]*(?:ms|s|km\/h|kph)?\s*)\bto\b(.+)/i.exec(absolute.trim());
  if (fromTo) {
    const [from, to] = [valuesIn(fromTo[1]!), valuesIn(fromTo[2]!)];
    if (from.length === 1 && to.length === 1) return to[0] === approved ? { unchanged: true } : { value: to[0]!, from: from[0]! };
  }
  const instead = /(.+?)(?:\binstead of\b|\bin place of\b|\b(?:up|down) from\b|\bwas\b|\bpreviously\b|\brather than\b)(.+)/i.exec(absolute);
  if (instead) {
    const [to, from] = [[...new Set(valuesIn(instead[1]!))], valuesIn(instead[2]!)];
    if (from.length === 1 && to.length === 1) return to[0] === approved ? { unchanged: true } : { value: to[0]!, from: from[0]! };
  }
  const others = [...new Set(values)].filter((v) => v !== approved);
  // "by 10 % compared to the approved 2.0 s"
  if (others.length === 0) return absolute !== text ? { why: DIFFERENCE } : { unchanged: true };
  // "1.1 s on wet roads, 1.2 s on dry ones": the approved value at the end, without a word that it is the old one.
  if (values.at(-1) === approved && values.length > 1 && !OLD.test(absolute)) return { why: SEVERAL };
  return others.length === 1 ? { value: others[0]! } : { why: SEVERAL };
}

/** Why a name comes without a usable value: there is no number, or one that cannot be this value. */
function noValue(item: Item, quote: string): string {
  if (item.kind === 'component') return 'The text gives no version.';
  const unusable = /(?:^|\s)[-\u2212]\s?\d|\d\s*(?:mph|m\/s|km\/h|kph|kmh|ms|s|sec|seconds?|metres?|meters?|m)\b/i.test(quote);
  return unusable ? `The text gives no value that can be read in ${item.def.unit}.` : 'The text gives no value.';
}

const joined = (names: string[]) => `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** For reading many work items: a component that no braking test depends on is worth a question only when its version is given. */
export function readForBraking(text: string, catalog: Names): ReadChange {
  const read = readChange(text, catalog);
  const unrelated = new Set([...catalog.parameters, ...catalog.components].filter((d) => !affectsBraking(d)).map((d) => d.label));
  return { ...read, unclear: read.unclear.filter((u) => !unrelated.has(u.label)) };
}

export function readChange(text: string, catalog: Names, asked = false): ReadChange {
  const items = itemsOf(catalog);
  const sentences = sentencesOf(text);
  const vehicles = otherVehicles(catalog);
  /** Whether the sentence, the title, or the line above a list asks for a test. */
  const testOrder = (at: number, sentence: string) => {
    const above = sentences.slice(0, at).filter((s) => /:\s*$/.test(s)).at(-1) ?? '';
    return [sentence, sentences[0]!, above].some((s) => TEST_ORDER.test(s));
  };
  const seen = new Map<Item, Array<{ value: Value; quote: string; at: number }>>();
  const unclear: UnclearChange[] = [];
  /** Mentions whose words fit several items, such as "brake threshold" where cars and crossing targets have one each. */
  const fitsSeveral: Array<{ items: Item[]; valued: boolean; unclear: UnclearChange }> = [];

  for (const [at, raw] of sentences.entries()) {
    const quote = raw.trim().slice(0, 240);
    const sentence = plain(raw);
    if (GAP.test(sentence) && WISH.test(sentence)) {
      for (const item of items) if (['brake', 'warn'].includes(roleOf(item) ?? '')) seen.set(item, [...(seen.get(item) ?? []), { value: { why: 'The text gives the time between warning and braking. Either value could change.' }, quote, at }]);
      continue;
    }
    const mentions = mentionsIn(sentence, items, text);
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
      // The value can also stand before the name, when the sentence names nothing else.
      const alone = i === 0 && mentions.every((x) => x.items.length === 1 && x.items[0] === item);
      const behind = newValue<ParamValue>(after, approved, valuesIn);
      const read = alone && (!behind || ('unchanged' in behind && /^\s*(?:instead of|in place of|rather than)\b/i.test(after))) ? (newValue<ParamValue>(`${sentence.slice(0, m.start)} ${behind ? after : ''}`, approved, valuesIn) ?? behind) : behind;
      // Without the name itself: "maximum active speed" sets no maximum.
      const before = sentence.slice(mentions[i - 1]?.end ?? 0, m.start);
      const against = OPEN.test(after) ? 'The text says that the value is still open.' : read && 'value' in read ? (objection(sentence, before, m.words, after, vehicles) ?? (item.kind === 'parameter' && item.def.unit === 's' && ONLY_SOME.test(after) ? FOR_SOME : null) ?? (testOrder(at, sentence) ? TO_TEST : null)) : null;
      const stated = (m.phrase || !isTerse(sentence)) && !WISH.test(sentence) && !PLEASE_DO.test(text);
      let value: Value = against ? { why: against } : !read && isLeftAlone(before, after) ? { unchanged: true, left: true } : read && 'value' in read && stated ? { ...read, stated } : read;
      if (value && 'why' in value && value.why === DIFFERENCE && item.kind === 'parameter' && typeof approved === 'number') {
        const to = afterDifference(sentence, approved, item.def.unit);
        if (to !== null) value = { why: `${DIFFERENCE} From the approved ${withUnit(approved, item.def.unit)} it would be ${withUnit(to, item.def.unit)}.` };
      }
      seen.set(item, [...(seen.get(item) ?? []), { value, quote, at }]);
    });
  }

  // "Brake threshold too high. Please reduce it from 1.2 s to 1.1 s": one item, and the approved value to know it by.
  const [only, ...more] = [...seen];
  if (only && more.length === 0 && only[1].every((u) => u.value === null)) {
    const [item, uses] = only;
    const approved = (item.kind === 'parameter' ? catalog.baseline.parameters : catalog.baseline.components)[item.def.key];
    const valuesIn = item.kind === 'parameter' ? (t: string) => numbersFor(t, item.def.unit) : versionsIn;
    for (const [at, raw] of sentences.entries()) {
      const sentence = plain(raw);
      const labelled = NEW_VALUE.exec(sentence);
      const value = newValue<ParamValue>(labelled ? sentence.slice(labelled[0].length) : sentence, approved ?? null, valuesIn);
      if (value && 'value' in value && (labelled || value.from === approved) && !objection(sentence, sentence, '', '', vehicles)) uses.push({ value, quote: raw.trim().slice(0, 240), at });
    }
  }

  const changes: FoundChange[] = [];
  const warnings: string[] = [];
  const already: string[] = [];
  let startElsewhere = 0;
  for (const [item, uses] of seen) {
    const { kind, def } = item;
    const { key, label } = def;
    const unit = item.kind === 'parameter' ? item.def.unit : undefined;
    const approved = (kind === 'parameter' ? catalog.baseline.parameters[key] : catalog.baseline.components[key]) ?? null;
    const valued = uses.filter((u): u is { value: { value: ParamValue; from?: ParamValue; stated?: true }; quote: string; at: number } => u.value !== null && 'value' in u.value);
    const wanted = valued.filter((u) => !u.value.stated);
    const given = wanted.length > 0 ? wanted : valued;
    const [first] = given;
    const doubtful = uses.find((u) => u.value && 'why' in u.value);
    if (doubtful) unclear.push({ label, why: (doubtful.value as { why: string }).why, quote: doubtful.quote });
    else if (new Set(given.map((u) => u.value.value)).size > 1) unclear.push({ label, why: SEVERAL, quote: first!.quote });
    else if (!first) {
      // "The warning comes at 2.0 s. Please adapt it" still asks for something.
      const open = uses.every((u) => u.value === null) ? uses[0] : uses.find((u) => u.value === null && ASKS.test(u.quote));
      if (open) unclear.push({ label, why: noValue(item, open.quote), quote: open.quote });
      else if (approved !== null && uses.some((u) => u.value && 'unchanged' in u.value && !u.value.left && WISH.test(plain(u.quote)) && !STAYS.test(plain(u.quote)))) already.push(`${label} is already ${withUnit(approved, unit)}.`);
    } else {
      const to = first.value.value;
      const checked = kind === 'parameter' ? parseEdits({ [key]: to }, catalog.parameters) : { ok: VERSION.test(String(to)), error: 'This is not a version Warrant can read.' };
      if (!checked.ok) {
        unclear.push({ label, why: 'error' in checked ? checked.error : '', quote: first.quote });
        continue;
      }
      const start = given.map((u) => u.value.from).find((v) => v !== undefined && v !== approved);
      const owner = start === undefined ? undefined : items.find((x) => roleOf(x) !== roleOf(item) && x.kind === 'parameter' && x.def.unit === unit && x.def.tryable && catalog.baseline.parameters[x.def.key] === start);
      if (owner) {
        unclear.push({ label, why: `The text starts from ${withUnit(start!, unit)}. That is ${owner.def.label} today; ${label} is ${withUnit(approved, unit)}.`, quote: first.quote });
        continue;
      }
      const doubt = doubtInText({ item, to, approved }, sentences, first.at, items, asked) ?? (first.value.stated ? { why: DESCRIBES, quote: first.quote } : null);
      if (doubt) {
        unclear.push({ label, ...doubt });
        continue;
      }
      changes.push({ kind, key, label, unit: unit ?? '', approved, to, quote: first.quote });
      if (start !== undefined) {
        startElsewhere += 1;
        warnings.push(`The request says ${label} is ${withUnit(start, unit)} today. The approved software has ${withUnit(approved, unit)}.`);
      }
    }
  }
  // "AEB drops out in the city. Please go to 80 km/h": worth a question, though no value is named.
  if (seen.size === 0 && fitsSeveral.length === 0 && /\b(?:AEBS?|emergency braking)\b/i.test(text)) {
    for (const item of items) {
      if (item.kind !== 'parameter' || !item.def.tryable) continue;
      const { unit, label, tryable } = item.def;
      for (const raw of sentences) {
        if (!ASKS.test(raw) && !(ASKS.test(text) && /\b(?:AEBS?|emergency brak(?:e|ing))\b/i.test(raw))) continue;
        const n = looseNumbersFor(plain(raw).replace(/(?<![\w.])\d+(?:\.\d+)?(?!\s*(?:ms|s|sec|km\/h|kph|kmh|m\/s)|[\d.])/gi, ' '), unit, tryable).find((v) => v !== catalog.baseline.parameters[item.def.key]);
        if (n === undefined) continue;
        unclear.push({ label, why: `The text does not name it, but speaks of ${withUnit(n, unit)}.`, quote: raw.trim().slice(0, 240) });
        break;
      }
    }
  }
  // "Brake threshold to 1.1 s, and let the warning lamp come on 2.3 s ahead": half an answer would be a wrong one.
  if ([...seen.values()].flat().some((u) => u.value !== null && 'value' in u.value)) {
    const taken = [...seen.values()].flat().flatMap((u) => (u.value && 'value' in u.value ? [u.value.value] : []));
    const known = new Set<ParamValue | null>([...taken, ...Object.values(catalog.baseline.parameters)]);
    for (const item of items) {
      if (item.kind !== 'parameter' || !item.def.tryable || seen.has(item) || fitsSeveral.some((f) => f.items.includes(item))) continue;
      const { unit, label, tryable } = item.def;
      for (const raw of sentences) {
        const sentence = plain(raw);
        // A sentence about nothing else can be read as a whole.
        const left = (items.some((x) => x !== item && isAbout(x, sentence)) ? sentence.split(APART) : [sentence])
          .filter((part) => isAbout(item, part) && !ANOTHER_WARNING.test(part) && !REPORTED.test(part) && (unit === 's' || WISH.test(part)))
          .flatMap((part) => looseNumbersFor(part, unit, tryable))
          .find((v) => !known.has(v));
        const vague = left === undefined && changes.length > 0 && sentence.split(APART).some((part) => isAbout(item, part) && MOVES.test(part) && !NEGATED.test(part) && !STAYS.test(part));
        if (left === undefined && !vague) continue;
        unclear.push({ label, why: left === undefined ? 'The text gives no value.' : `The text does not name it, but speaks of ${withUnit(left, unit)}.`, quote: raw.trim().slice(0, 240) });
        break;
      }
    }
  }
  // A title such as "Lower the brake threshold" is settled by the sentence that says which one, and to what.
  const settled = new Set(changes.map((c) => c.key));
  const open = fitsSeveral.filter((f) => f.valued || !f.items.some((x) => settled.has(x.def.key)));
  // One question for the same choice, and the one with a value in its sentence.
  unclear.unshift(...new Map(open.sort((a, b) => Number(a.valued) - Number(b.valued)).map((f) => [f.unclear.why, f.unclear])).values());
  const title = text.split('\n')[0]!;
  const where = changes.map((c) => ONLY_WHERE.exec(c.quote)?.[1] ?? ONLY_WHERE.exec(title)?.[1]).find((w) => w !== undefined);
  if (where) warnings.push(`The text speaks of ${where.toLowerCase()}. The answer is for a change that always applies.`);
  return { changes, unclear, warnings, startElsewhere, ...(changes.length === 0 && unclear.length === 0 && already.length > 0 && { already }) };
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
  const last = new Map<string, { change?: FoundChange; quote: string; at: number }>();
  for (const [at, comment] of comments.entries()) {
    const said = reader(comment, catalog);
    for (const change of said.changes) last.set(change.label, { ...(!isWithdrawn(change.quote) && { change }), quote: change.quote, at });
    for (const u of said.unclear) if (u.why === TURNED_DOWN) last.set(u.label, { quote: u.quote, at });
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

  // Less clear words: a correction in passing, "we don't need this any more", another number.
  const items = itemsOf(catalog);
  const all = changes;
  for (const c of all) {
    const item = items.find((x) => x.def.key === c.key)!;
    const settled = last.get(c.label)?.change?.to === c.to ? last.get(c.label)!.at + 1 : 0;
    const known = all.filter((x) => x !== c).flatMap((x) => (x.approved === null ? [x.to] : [x.to, x.approved]));
    const value = { item, to: c.to, approved: c.approved, known };
    const later = comments.slice(settled);
    const confirmed = later.reduce((at, comment, i) => (confirms(value, comment) ? i : at), -1);
    const doubt = later.slice(confirmed + 1).flatMap((comment) => doubtInComment(value, comment, items) ?? []).at(-1);
    if (doubt) {
      changes = changes.filter((x) => x !== c);
      unclear = [...unclear, { label: c.label, ...doubt }];
    }
  }
  const { already, ...rest } = read;
  return { ...rest, changes, unclear, ...(already && changes.length === 0 && unclear.length === 0 && { already }) };
}
