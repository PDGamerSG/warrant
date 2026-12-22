// The words a change request uses: how people name a value or a component, and how they write
// its numbers. read-change.ts puts them together, and doubts.ts looks for what speaks against them.

import type { Catalog, CatalogParameter } from '../approvals/catalog';
import type { ComponentDef } from '../engine/types';

export type Names = Pick<Catalog, 'parameters' | 'components' | 'baseline'> & Partial<Pick<Catalog, 'approval'>>;
export type Item = { kind: 'parameter'; def: CatalogParameter } | { kind: 'component'; def: ComponentDef };

/** What a value does in the car. It decides which plain words can mean it. */
type Role = 'brake' | 'warn' | 'speed';

export function roleOf(item: Item): Role | null {
  if (item.kind === 'component') return null;
  const words = `${item.def.label}; ${item.def.tryable?.meaning ?? ''}`;
  if (/speed up to which .*braking is active|\bactive speed\b/i.test(words)) return 'speed';
  if (/before (?:an? )?(?:impact|collision) at which .*\bwarn|\bwarning lead\b/i.test(words)) return 'warn';
  return /before (?:an? )?(?:impact|collision) at which .*\bbrak|\bbrak(?:e|ing) threshold\b/i.test(words) ? 'brake' : null;
}

/** "At 1.1 s TTC" behind the word. */
const AT_TTC = '\\s+at(?=\\s+\\d+(?:\\.\\d+)?\\s*(?:ms|milliseconds?|s|secs?|seconds?)\\s+TTC\\b)';

/** Other names for a value. */
const NAMES: Record<Role, string[]> = {
  brake: [
    'br(?:ea?|a)?k(?:e|ing)?\\s+th?r?e?sh+(?:h?old)?s?',
    'brk\\s+thr\\.?',
    '(?:brak(?:e|ing)|intervention)\\s+(?:(?:activation|trigger|intervention)\\s+)?(?:threshold|trigger|point)s?(?:\\s+(?:time|timing))?',
    // "1.1 s TTC" is a value with its kind behind it, and names nothing that follows.
    '(?<!\\d\\s*(?:ms|milliseconds?|s|secs?|seconds?)\\s+)ttc(?:\\s+threshold)?',
    'time[- ]to[- ]collision threshold',
    'brak(?:e|ing)\\s+lead(?:\\s+time)?',
    `brak(?:es?|ing)${AT_TTC}`,
  ],
  warn: [
    '(?:warn(?:ing)?|alert|FCW)\\s+(?:lead\\s+time|lead|time|timing|threshold|TTC)',
    // The lead time of the brakes is another value.
    '(?<!\\b(?:brak(?:e|ing)|AEBS?|intervention)\\s+)lead time(?: of the warning)?',
    // The time to collision of the warning is not that of the brakes.
    '(?:TTC|time[- ]to[- ]collision)(?:\\s+threshold)?\\s+(?:of|for)\\s+(?:the\\s+)?(?:driver\\s+|(?:forward\\s+)?collision\\s+)?(?:warning|alert|FCW)',
    'warn\\w*\\s+(?:the\\s+driver\\s+)?at\\s+(?:a\\s+)?TTC(?:\\s+of)?',
    `warn(?:ing)?(?:\\s+the\\s+driver)?${AT_TTC}`,
  ],
  speed: [
    '(?:highest|max(?:imum|imal|\\.)?|top)\\s+(?:active|activation|AEBS?|(?:emergency\\s+)?braking)\\s+speed',
    'AEBS?\\s+(?:(?:highest|max(?:imum|imal|\\.)?|top)\\s+)?(?:speed(?:\\s+(?:range|limit))?|limit)',
    '(?:(?:upper\\s+)?speed\\s+limit|(?:highest|max(?:imum|imal|\\.)?|top|upper)\\s+speed)\\s+(?:for|of)\\s+(?:the\\s+)?(?:(?:emergency|automatic|autonomous)\\s+brak(?:e|ing)|AEBS?)',
    '(?:highest|max(?:imum|imal)?|top)\\s+speed\\s+(?:at|for|up\\s+to)\\s+which\\s+(?:the\\s+)?(?:(?:emergency|automatic|autonomous)\\s+brak(?:e|ing)|AEBS?)(?:\\s+(?:is|stays)\\s+active|\\s+works)?',
    'AEBS?\\s+upper\\s+speed(?:\\s+limit)?',
    'AEBS?\\s+v[-_ ]?max|v[-_ ]?max\\s+(?:of|for)\\s+(?:the\\s+)?AEBS?',
  ],
};

const SYSTEM = '(?:(?:emergency|automatic|autonomous)\\s+brak(?:e|ing)|AEBS?)';
const WILL = '(?:(?:should|shall|must|has|have|needs?|to|will|now|also|therefore|always|then|only)\\s+)*';
const STARTS = '(?:starts?|begins?|comes?|sets?\\s+in|kicks?\\s+in|triggers?|engages?|intervenes?|(?:be|is)\\s+(?:triggered|initiated|started))';
const SOMEWHAT = '(?:(?:a\\s+)?(?:bit|little|much|slightly)\\s+)?';
const A_SPEED = '(?=\\s*:?\\s*\\d{2,3}(?![\\d.]*\\s*(?:s|ms|%|m(?!\\/s))\\b)(?!\\.\\d))';

/** "2.5 s before impact" right behind the word. */
const SO_LONG_BEFORE = '(?=[:\\s]+(?:at\\s+)?\\d+(?:\\.\\d+)?\\s*(?:ms|milliseconds?|s|secs?|seconds?)\\s+(?:before|ahead|prior))';
/** "0.1 s earlier" somewhere behind the word. */
const MOVED = '(?=[^.;]{0,40}\\s\\d+(?:\\.\\d+)?\\s*(?:ms|milliseconds?|s|secs?|seconds?)\\s+(?:earlier|sooner|later))';

/** Whole phrases that mean a value, such as "braking starts 1.1 s before a collision". */
const PHRASES: Record<Role, string[]> = {
  brake: [
    '(?:starts?|begins?)\\s+(?:to\\s+brake|braking)',
    `braking${MOVED}`,
    `(?:brakes?|braking)${SO_LONG_BEFORE}`,
    `(?:${SYSTEM}|braking)\\s+${WILL}${STARTS}`,
    `(?:brakes?|braking)\\s+${SOMEWHAT}(?:earlier|sooner|later)`,
  ],
  warn: [
    `(?:driver\\s+|(?:forward\\s+)?collision\\s+)?(?:warning|alert|FCW)\\s+${WILL}(?:comes?|starts?|begins?|moves?|appears?|at)`,
    'warn(?:s|ed)?\\s+(?:the\\s+)?drivers?',
    '(?:be|is|are|gets?)\\s+warned',
    `(?:be|is|are|gets?)\\s+(?:told|alerted|informed|notified)${SO_LONG_BEFORE}`,
    `warn(?:s|ed)?\\s+${SOMEWHAT}(?:earlier|sooner|later)`,
    'warn(?=\\s+\\d)',
    `(?:driver\\s+)?warning${MOVED}`,
    `(?:(?:driver|collision)\\s+)?(?:warning|alert)${SO_LONG_BEFORE}`,
  ],
  speed: [
    `${SYSTEM}(?:\\s+[a-z]+){0,8}?\\s+up\\s+to(?:\\s+and\\s+including)?${A_SPEED}`,
    `${SYSTEM}(?:\\s+[a-z]+){0,4}?\\s+(?:switch(?:es|ed)?\\s+)?off\\s+(?:above|over|at)${A_SPEED}`,
    `(?:active|works?)\\s+up\\s+to(?:\\s+and\\s+including)?${A_SPEED}`,
  ],
};

/** A phrase such as "the warning starts" means these values only in a text about braking or a collision. */
const ABOUT_BRAKING = /\b(?:AEBS?|brak\w*|collisions?|impact|crash|lead time)\b|\bwarn\w*\s+(?:the\s+driver\s+)?(?:earlier|later|sooner)\s*[(:]?\s*\d/i;

/** The time between the two, which is a value of neither. */
export const GAP = /\b(?:gap|interval|distance|difference|time)\s+between\b(?=[^.;]*\b(?:warn|alert))(?=[^.;]*\bbrak)/i;

/** "To 2.2 s", ": 2.2 s" or just "2.2 s" right behind a word. */
const GETS_TIME = '(?=\\s*(?:[:=|]\\s*|(?:(?:should|must|shall|has|needs?|goes|moves?|changes?)\\s+)?(?:(?:to|on|from|be)\\s+)*)\\d+(?:\\.\\d+)?\\s*(?:ms|milliseconds?|s|secs?|seconds?)(?![A-Za-z/]))';
const WARNS_OF = 'belt|door|battery|tyre|tire|lane|departure|fuel|oil|parking|speed|temperature|pressure|fatigue|drowsiness|engine|low';
export const ANOTHER_WARNING = new RegExp(`\\b(?:${WARNS_OF})\\s+(?:warning|alert)\\b`, 'i');

/** Short names, in a text about braking: "brake threshold to 1.1 s and the warning to 2.2 s". */
const SHORT: Partial<Record<Role, string>> = {
  brake: `(?:(?:emergency|automatic|autonomous)\\s+)?brak(?:es?|ing)${GETS_TIME}`,
  warn: `(?:driver\\s+|(?:forward\\s+)?collision\\s+)?(?<!\\b(?:${WARNS_OF})\\s)(?:warning|alert|FCW)${GETS_TIME}`,
};

/** Words that show which value a sentence is about, without naming it. */
const TOPIC: Record<Role, RegExp> = {
  brake: /\bbrak\w*|\bth?re?sh\w*|\bttc\b/i,
  warn: /\bwarn\w*|\blead time\b|\balert\w*|\bFCW\b/i,
  speed: /\bspeed\b|\bactive\b|\b(?:AEBS?|function)\b.*\bup to\b/i,
};

export const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');

export function isAbout(item: Item, sentence: string): boolean {
  const role = roleOf(item);
  const { key, label } = item.def;
  const last = label.split(/\s+/).at(-1)!;
  const names = [escaped(key), escaped(label.split(',')[0]!), ...(item.kind === 'component' && last.length > 3 ? [escaped(last)] : [])];
  return (role !== null && TOPIC[role].test(sentence)) || new RegExp(`\\b(?:${names.join('|')})\\b`, 'i').test(sentence);
}

/** Ways to write a name. "Brake threshold, crossing" is also "crossing brake threshold" or "brake threshold for crossing targets". */
function spellings(def: { key: string; label: string }): string[] {
  const [head, ...rest] = def.label.split(/,\s*/);
  const tail = rest.join(', ');
  const part = escaped(tail.replace(/s$/, ''));
  const both = tail
    ? [`${escaped(head!)}[,\\s(]+(?:(?:for|on|at|with)\\s+)?(?:the\\s+)?${part}(?:s|\\b)(?:\\s+targets?)?`, `${part}s?[-\\s]+(?:target[-\\s]+)?${escaped(head!)}`]
    : [];
  // The braking controller is also the brake ctrl.
  return [escaped(def.key), ...[escaped(def.label), ...both].map((p) => p.replace(/\bbrak(?:e|ing)\b/gi, 'brak(?:e|ing)').replace(/\bcontroller\b/gi, '(?:controller|ctrl)'))];
}

export interface Mention {
  start: number;
  end: number;
  /** Several when the words fit more than one item. */
  items: Item[];
  words: string;
  /** Set for a phrase such as "the warning starts", which can also describe what the car does. */
  phrase?: true;
}

/** The controller of a trailer brake is another part. */
const OTHER_BRAKE = '(?<!\\b(?:trailer|parking|park|hand|engine|exhaust)[\\s-]+)';

/** Finds the items a sentence names. `text` is all of the request, which tells what its phrases are about. */
export function mentionsIn(sentence: string, items: Item[], text: string): Mention[] {
  const all: Mention[] = [];
  const add = (pattern: string, matching: Item[], phrase = false) => {
    for (const m of sentence.matchAll(new RegExp(`(?<![\\w.])(?:${pattern})(?![\\w]|\\.\\w)`, 'gi'))) {
      all.push({ start: m.index, end: m.index + m[0].length, items: matching, words: m[0], ...(phrase && { phrase }) });
    }
  };
  for (const item of items) for (const spelling of spellings(item.def)) add(item.kind === 'component' ? OTHER_BRAKE + spelling : spelling, [item]);
  // "Brake threshold" alone, where the approval has one for cars and one for crossing targets.
  const heads = new Map<string, Item[]>();
  for (const item of items) {
    const head = item.def.label.split(',')[0]!;
    if (head !== item.def.label) heads.set(head, [...(heads.get(head) ?? []), item]);
  }
  for (const [head, matching] of heads) add(escaped(head), matching);
  // "Controller to 4.2.0": the last word of a component is enough when a version follows.
  for (const last of new Set(items.flatMap((x) => (x.kind === 'component' ? [x.def.label.split(/\s+/).at(-1)!] : [])))) {
    if (last.length > 3) add(`${escaped(last)}(?=\\s+(?:(?:to|version)\\s+)?v?\\d+\\.\\d)`, items.filter((x) => x.kind === 'component' && x.def.label.endsWith(last)));
  }
  // "AEB lead time" can be the time of the warning or of the brakes.
  const lead = items.filter((x) => ['brake', 'warn'].includes(roleOf(x) ?? ''));
  if (lead.length > 1) add('(?:AEBS?|intervention)\\s+lead\\s+time', lead);
  // "The gap between warning and braking should be 1 second" gives neither of the two.
  const aboutBraking = ABOUT_BRAKING.test(text) && !GAP.test(sentence);
  for (const role of ['brake', 'warn', 'speed'] as const) {
    const meant = items.filter((x) => roleOf(x) === role);
    if (meant.length === 0) continue;
    for (const words of NAMES[role]) add(words, meant);
    if (!aboutBraking) continue;
    for (const words of PHRASES[role]) add(words, meant, true);
    if (SHORT[role]) add(SHORT[role], meant);
  }

  const taken: Mention[] = [];
  for (const m of all.sort((a, b) => b.end - b.start - (a.end - a.start) || a.items.length - b.items.length)) {
    if (!taken.some((t) => m.start < t.end && t.start < m.end)) taken.push(m);
  }
  return taken.sort((a, b) => a.start - b.start);
}

/** The same names in plain words, for a search in Jira. */
const SEARCHED: Record<Role, string[]> = {
  brake: ['braking threshold', 'TTC threshold', 'time to collision threshold', 'brake later', 'brake earlier', 'braking starts'],
  warn: ['warning lead', 'warn the driver'],
  speed: ['active speed', 'activation speed', 'emergency braking', 'AEB'],
};

export const searchedFor = (item: Item): string[] => {
  const role = roleOf(item);
  return role ? SEARCHED[role] : [];
};

const UNIT = 'ms|milliseconds?|seconds?|secs?|s|km\\/h|kph|kmph|kmh|m\\/s|mph';
const NUMBER = new RegExp(`(?<![\\w.-])(\\d+(?:\\.\\d+)?)(?![\\w-]*\\d|\\.\\d)(?:\\s*(${UNIT})(?![A-Za-z/]))?`, 'gi');

/** A number in the unit of a value. Null when its own unit says that it is something else, such as mph, which has no exact value in km/h. */
function inUnit(n: number, given: string, unit: string): number | null {
  const g = given.toLowerCase();
  const exact = (x: number) => Number(x.toFixed(6));
  if (unit === 's') return /^(?:ms|milli)/.test(g) ? exact(n / 1000) : g.startsWith('s') ? n : null;
  if (unit === 'km/h') return g.startsWith('k') ? n : g === 'm/s' ? exact(n * 3.6) : null;
  return g === unit.toLowerCase() ? n : null;
}

/** What stands before a number without a unit when it is meant as the value: nothing, a sign, or a word such as "to". */
const LEADS_TO_VALUE = /(?:^|[=:|(,]|\b(?:to|from|is|be|becomes?|was|of|than|as|and|or|between|now|currently))\s*$/i;
/** What follows a number that counts something else. */
const COUNTS_OTHERS = /^\s*(?:%|[a-z])/i;

/** The numbers of a text that can be this value, in its own unit. A bare number needs words that make it one. */
export function numbersFor(text: string, unit: string): number[] {
  return [...text.matchAll(NUMBER)].flatMap((m): number[] => {
    const [n, given] = [Number(m[1]), m[2]];
    if (!given) {
      const after = text.slice(m.index + m[0].length);
      const connected = LEADS_TO_VALUE.test(text.slice(0, m.index)) && (!COUNTS_OTHERS.test(after) || /^\s*(?:to|and|or|instead|was|previously|rather|as|for|in|on|at|from|now|today|is)\b/i.test(after));
      return connected ? [n] : [];
    }
    const value = inUnit(n, given, unit);
    return value === null ? [] : [value];
  });
}

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const A_COUNT = new RegExp(`^\\s*(?:%|percent\\b|of\\b|(?!is\\b|was\\b|as\\b|this\\b)[a-z]*s\\b|${MONTH}\\b)`, 'i');

/** Numbers that may be this value in loose talk, such as "max. 90 please": in its range, and not a count or a date. */
export function looseNumbersFor(text: string, unit: string, { lo, hi }: { lo: number; hi: number }): number[] {
  return [...text.matchAll(NUMBER)].flatMap((m): number[] => {
    const [n, given] = [Number(m[1]), m[2]];
    const bare = unit === 's' ? m[1]!.includes('.') : true;
    const value = given ? inUnit(n, given, unit) : bare && !A_COUNT.test(text.slice(m.index + m[0].length)) ? n : null;
    return value !== null && value >= lo && value <= hi ? [value] : [];
  });
}

/** "4.2.0", but not the 6.8 of a 6.8L engine. */
export const versionsIn = (text: string): string[] => [...text.matchAll(/(?<![\w.-])v?(\d+(?:\.\d+)+)(?![\w.]*\d)(?![\s-]*(?:%|(?:ms|s|secs?|seconds?|m|km|km\/h|kph|mph|m\/s|l|lit(?:er|re)s?|v|volts?|kwh?|nm|mm|cm|kg|lbs?|bar)(?![A-Za-z])))/gi)].map((m) => m[1]!);

const AMOUNT = '(\\d+(?:\\.\\d+)?)\\s*(ms|milliseconds?|seconds?|secs?|s|km\\/h|kph|kmh|%|percent)';
/** "+0.1 s" is a difference. A dash before a number is mostly a separator. */
const SIGNED = new RegExp(`(?<=^|[\\s:|(])\\+\\s?${AMOUNT}`, 'gi');
const BY = new RegExp(`\\bby\\s+(?:about\\s+)?(?:${AMOUNT}|\\d+(?:\\.\\d+)?)(?![A-Za-z/])`, 'gi');
const COMPARED = new RegExp(`${AMOUNT}\\s+(earlier|sooner|later|higher|lower|more|less|longer|shorter)\\b`, 'gi');
const UP = /\b(?:earlier|sooner|higher|more|longer|rais(?:e|ed|ing)|increas(?:e|ed|ing)|extend(?:ed)?|lengthen(?:ed)?)\b/i;
const DOWN = /\b(?:later|less|shorter|lower(?:ed|ing)?|shorten(?:ed)?|reduc(?:e|ed|ing)|decreas(?:e|ed|ing)|cut)\b/i;

/** The text without amounts such as "by 0.1 s" or "0.1 s later", which are no values. */
export const withoutDifferences = (text: string) => [COMPARED, BY, SIGNED].reduce((t, pattern) => t.replace(pattern, ' '), text);

/** The value that a difference in the sentence would lead to from the approved one. Null when its direction or size is not clear. */
export function afterDifference(sentence: string, approved: number, unit: string): number | null {
  const [[compared], [by], [signed]] = [COMPARED, BY, SIGNED].map((pattern) => [...sentence.matchAll(pattern)]) as [RegExpMatchArray[], RegExpMatchArray[], RegExpMatchArray[]];
  const found = compared ?? by ?? signed;
  const [n, given] = [Number(found?.[1]), found?.[2]];
  if (!given || Number.isNaN(n)) return null;
  const amount = /^(?:%|percent)$/i.test(given) ? (approved * n) / 100 : inUnit(n, given, unit);
  const words = compared?.[3] ?? (by ? sentence : 'more');
  if (amount === null || UP.test(words) === DOWN.test(words)) return null;
  return Number((approved + (UP.test(words) ? amount : -amount)).toFixed(6));
}

const NUMBER_WORDS: Record<string, string> = { 'half a': '0.5', 'one and a half': '1.5', 'two and a half': '2.5', one: '1', two: '2', three: '3' };

/** Words worth reading in spite of a typing mistake, and look-alikes that mean something else. */
const VOCABULARY = ['warning', 'braking', 'threshold', 'highest', 'controller', 'emergency', 'collision'];
const LOOK_ALIKE = new Set(['warming', 'baking', 'warring', 'controlled', 'collusion']);

/** Whether two words differ in one letter: left out, added, changed, or swapped with the next. */
function oneSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

const spelled = (word: string): string => {
  const w = word.toLowerCase();
  if (w.length < 6 || LOOK_ALIKE.has(w) || VOCABULARY.includes(w)) return word;
  return VOCABULARY.find((v) => oneSlip(w, v)) ?? word;
};

/** Arrows as "to" and decimal commas as points, for matching. Quotes keep the original text. */
export const plain = (text: string) =>
  text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\b(half a|(?:one|two) and a half|one|two|three)(?=\s+seconds?\b)/gi, (w) => NUMBER_WORDS[w.toLowerCase()] ?? w)
    // The number or letter of a list entry.
    .replace(/^\s*\(?(?:\d{1,2}|[a-z])[).]\s+/i, '')
    .replace(/[A-Za-z]{6,}/g, spelled)
    .replace(/(?<![\d.,])(\d),(\d{3})(?=\s*(?:ms|milli))/gi, '$1$2')
    .replace(/\s*(?:→|➔|⇒|-+>|=+>)\s*/g, ' to ')
    .replace(/(?<![\d,])(\d+),(\d{1,2})(?![\d,])/g, '$1.$2');

/** The sentences and lines of a text. A question mark ends one only when `questions` is set. */
export const sentencesOf = (text: string, questions = false): string[] => text.split(questions ? /\n|;|[.?!](?=\s|$)/ : /\n|;|\.(?=\s|$)/);

export const NEGATED = /\b(?:not|never|no|cannot|without|avoid|(?:do|does|is|are|was|were|wo|ca|must|should|has|have)n't)\b(?!\s+(?:forget|hesitate|only)\b)/i;
export const STAYS = /\b(?:keeps?|stays?|remains?|unchanged|untouched|leave)\b/i;
