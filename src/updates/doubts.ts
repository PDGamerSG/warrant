// What speaks against a value that was read. A sentence can name a new value clearly while the
// rest of the request takes it back, corrects it, or wants the opposite. Then nobody but its
// author can say what is meant, so the value is asked for and not used.

import type { ParamValue } from '../engine/types';
import { withUnit } from '../view/format';
import { isAbout, looseNumbersFor, NEGATED, plain, roleOf, sentencesOf, STAYS, versionsIn, type Item } from './change-words';

export interface Doubt {
  why: string;
  quote: string;
}

interface Read {
  item: Item;
  to: ParamValue;
  approved: ParamValue | null;
  /** Values of other items in the same request, which are not meant for this one. */
  known?: readonly ParamValue[];
}

const CONDITION = /\b(?:if(?!\s+(?:possible|needed|necessary))|unless|provided that|in case|depend(?:s|ing) on|subject to|as soon as(?!\s+possible)|once(?!\s+(?:more|again)))\b/i;
const CONDITION_AFTER = /^\W*(?:but\s+)?only\s+(?:if|once|after|when)\b|^\W*but\s+(?:if|once|after|not before)\b|\bif not\b|\botherwise\s+(?:we|it|leave|keep|stay)\b|\bnot before\b|\bwait (?:for|until)\b/i;
const NOT_YET = /(?:\bnot|n't)\b.{0,30}\b(?:implement|change|merge|start|do|use|install)\w*\b.{0,30}\byet\b/i;
const REQUEST = /\bplease\b|\b(?:could|can|would|will) (?:you|someone|somebody|anyone)\b/i;
const CONSIDERED = /\b(?:maybe|perhaps|might|idea|options?|considering|wondering|thinking (?:about|of)|what if|nice to have|long[- ]term|some ?day|(?:for|under|to) discuss(?:ion)?|to be discussed|undecided|rumou?rs?)\b/i;
const TAKES_BACK = /\b(?:do not|don't|never|must not|mustn't|should not|shouldn't|cannot|can't)\b[^,;]*\b(?:take|use|install|integrate|merge|apply|implement|deploy|include|change|want|need|like)\b[^,;]*\b(?:this|that|it|one|them)\b/i;
const APPROVED_STAYS = /\b(?:stay|remain|keep|back|return|revert)\w*\b.*\b(?:approved|released|current|previous|old)\s+(?:values?|settings?|versions?|software)\b/i;
const APPROVED_REMAINS = /\b(?:approved|released|current)\s+(?:values?|settings?|versions?|software)\b.*\b(?:stay|remain)s?\b/i;
const REFUSED = /^\W*(?:it (?:was|is) |this (?:was|is) |that (?:was|is) )?(?:rejected|refused|declined|cancell?ed|skipped|dropped|not (?:accepted|approved|agreed))\b/i;
const NOTHING = /\b(?:nothing (?:to (?:do|change|implement)|to be (?:done|changed|implemented)|changes)|no (?:changes? (?:is |are )?(?:needed|required|requested|planned)|action (?:is )?(?:needed|required))|(?:for|just for) (?:your |our )?info(?:rmation)?(?: only)?|(?:values?|settings?|software) (?:for|in|of) (?:the|our) (?:vehicle|car|series)\b.{0,20}\bnot (?:be )?(?:touched|changed|affected))\b/i;
const ONLY_FOR = /\b(?:was|were|is|are)\s+(?:meant\s+)?only\s+for\b/i;
const THE_REST = /\b(?:else|others?|rest|remaining)\b/i;
const SETS = /^\W*(?:set|change|raise|lower|increase|reduce|move|put)\b/i;
const DECIDES = /\b(?:agreed?|enough|final|instead|rather|decided|better|prefer|let's|we take|go (?:for|with)|should be|correct(?:ion|ed)?)\b/i;
const WITHDRAWN =
  /\b(?:ignore|obsolete|skip(?:ped)?|never mind|postpon\w*|abandon\w*|on hold|hold off|hold (?:this|it|that)|not sure|wait|typo|mistake|wrong|revert\w*|undo|disagree|no longer|any ?more|before anybody|mixed up|swapped|not (?:yet )?decided|(?:let's|we (?:will|have to|need to|must|should)) (?:decide|discuss|talk)|(?:cancel|withdr[ae]w|reject|declin)\w*)\b|\b(?:not|no|cannot|[a-z]+n't)\s+(?:need\w*|want\w*|agree\w*|do|change|take|implement|use)\b|\b(?:take|taken|leave|move|moved)\b.*\bout\b|\b(?:out of|not part of) this (?:ticket|issue|request|work item)\b|\b(?:moved?|now) (?:to|in) (?:[A-Z][A-Z0-9]+-\d+|another|a separate|its own)|\bhandled (?:there|separately|elsewhere)\b/i;

const numeric = (x: ParamValue | null): x is number => typeof x === 'number';

/** Whether a sentence is only about something else that the approval names. */
const aboutOthers = (item: Item, items: readonly Item[], sentence: string) => !isAbout(item, sentence) && items.some((x) => x !== item && isAbout(x, sentence));

/** Values other than the read one. The approved value says nothing new, unless the sentence wants to stay with it. */
function otherValues({ item, to, approved, known = [] }: Read, sentence: string): ParamValue[] {
  const values: ParamValue[] =
    item.kind === 'component'
      ? versionsIn(sentence)
      : looseNumbersFor(sentence, item.def.unit, item.def.tryable ?? { lo: 0, hi: 0 });
  return values.filter((v) => v !== to && !known.includes(v) && (v !== approved || STAYS.test(sentence)));
}

/** "It should be 1.2 s": the approved value is the wanted one. */
function wantsApproved(sentence: string, approved: ParamValue | null): boolean {
  const wanted = [...sentence.matchAll(/\b(?:(?:should|must|shall|has to|needs? to)\s+(?:be|go back to|return to|read)|back to)\s+(?:at\s+|again\s+)?v?(\d+(?:\.\d+)*)/gi)].map((m) => m[1]!);
  return approved !== null && wanted.some((v) => (numeric(approved) ? Number(v) === approved : v === approved));
}

const EARLIER_LATER = String.raw`[^.,;]{0,30}?\b(too\s+)?(early|late|earlier|sooner|later)\b(?!\s+(?:tests?|versions?|builds?|releases?|requests?|tickets?|software|comments?|mails?|on\b))`;
const ACTS = { brake: /\b(?:brak\w*|react\w*)/i, warn: /\b(?:warn\w*|react\w*)/i };

/** Whether the text wants braking or the warning earlier or later. Null when it says neither, or both. */
function wanted(role: 'brake' | 'warn', sentences: readonly string[]): 'earlier' | 'later' | null {
  const other = role === 'brake' ? /\bwarn/i : /\bbrak/i;
  const pattern = new RegExp(ACTS[role].source + EARLIER_LATER, 'gi');
  const wishes = new Set<'earlier' | 'later'>();
  for (const part of sentences.flatMap((s) => s.split(/[,;]|\b(?:so|because|but|and)\b/i))) {
    if (other.test(part) || NEGATED.test(part)) continue;
    for (const [, too, word] of part.matchAll(pattern)) {
      const early = /^(?:early|earlier|sooner)$/i.test(word!);
      if (!too && /^(?:early|late)$/i.test(word!)) continue;
      wishes.add(early === (too !== undefined) ? 'later' : 'earlier');
    }
  }
  return wishes.size === 1 ? [...wishes][0]! : null;
}

/** What the request itself says against a value read from the sentence at `at`. With `asked` the words are a question put to Warrant, not a request in a work item. */
export function doubtInText(read: Read, sentences: readonly string[], at: number, items: readonly Item[], asked = false): Doubt | null {
  const { item, to, approved } = read;
  const said = sentences[at]!;
  const doubt = (why: string, quote = said): Doubt => ({ why, quote: quote.trim().slice(0, 240) });
  // Someone who asks "which tests still count if the threshold goes to 1.1 s?" means that value.
  if (!asked) {
    if (CONDITION.test(plain(said))) return doubt('The text makes it depend on something.');
    if (CONSIDERED.test(said)) return doubt('The text only considers it.');
    if (said.includes('?') && !REQUEST.test(said)) return doubt('The text only asks about it.');
  }

  const nothing = sentences.find((s) => NOTHING.test(s));
  if (nothing !== undefined) return doubt('The text says that nothing changes.', nothing);

  // "Set warning to 2.4 s" in the title, and 2.2 s further down.
  for (const raw of sentences.slice(0, at)) {
    const sentence = plain(raw);
    if (!SETS.test(sentence) || !isAbout(item, sentence) || items.some((x) => x !== item && isAbout(x, sentence))) continue;
    const [other] = otherValues(read, sentence);
    if (other !== undefined) return doubt(`The text also speaks of ${withUnit(other, item.kind === 'parameter' ? item.def.unit : undefined)}.`, raw);
  }

  // "That one" is the last thing named before it.
  let meant = true;
  for (const raw of sentences.slice(at + 1)) {
    const sentence = plain(raw);
    if (isAbout(item, sentence)) meant = true;
    else if (items.some((x) => isAbout(x, sentence))) {
      meant = false;
      continue;
    }
    if (!meant) continue;
    if (CONDITION_AFTER.test(sentence)) return doubt('The text makes it depend on something.', raw);
    if (TAKES_BACK.test(sentence) || NOT_YET.test(sentence)) return doubt('The text says that it should not be used.', raw);
    if (REFUSED.test(sentence)) return doubt('The text says that this value is not wanted.', raw);
    if ((APPROVED_STAYS.test(sentence) || APPROVED_REMAINS.test(sentence) || ONLY_FOR.test(sentence)) && !THE_REST.test(sentence)) return doubt('The text says that the approved values stay.', raw);
    if (wantsApproved(sentence, approved)) return doubt('The text says that the approved value is the right one.', raw);
    const [other] = isAbout(item, sentence) || DECIDES.test(sentence) || STAYS.test(sentence) ? otherValues(read, sentence) : [];
    if (other !== undefined) return doubt(`The text also speaks of ${withUnit(other, item.kind === 'parameter' ? item.def.unit : undefined)}.`, raw);
  }

  const role = roleOf(item);
  if ((role === 'brake' || role === 'warn') && numeric(to) && numeric(approved) && to !== approved) {
    const wish = wanted(role, sentences.map(plain));
    const gets = to > approved ? 'earlier' : 'later';
    if (wish && wish !== gets) return doubt(`The text wants it ${wish}, but ${to} s is ${gets} than the approved ${approved} s.`);
  }
  return null;
}

/** Whether a sentence takes its value back while naming it, such as "take the media app out, 9.2.1 has a problem". */
export const isWithdrawn = (sentence: string) => WITHDRAWN.test(plain(sentence));

const CONFIRMS = /\b(?:ok(?:ay)?|yes|agreed|as (?:written|requested|planned)|it is|go ahead|confirmed|convinced|is (?:right|correct|fine|final))\b/i;

/** Whether a comment says that the value is right after all, such as "OK, 1.35 it is". */
export function confirms(read: Read, comment: string): boolean {
  const { item, to } = read;
  const named = sentencesOf(comment, true).map(plain).map((s) => ({
    sentence: s,
    values: item.kind === 'component' ? versionsIn(s) : looseNumbersFor(s, item.def.unit, item.def.tryable ?? { lo: 0, hi: 0 }),
  }));
  const wantsAnother = named.some((n) => n.values.some((v) => v !== to) && /\b(?:please|take|use|set|make|let's|instead|it is)\b/i.test(n.sentence));
  return (
    !wantsAnother &&
    named.some(
      ({ sentence, values }, i) =>
        (values as ParamValue[]).includes(to) && values.every((v) => v === to) && !NEGATED.test(sentence) && !WITHDRAWN.test(sentence) && CONFIRMS.test(`${named[i - 1]?.sentence ?? ''} ${sentence}`),
    )
  );
}

/** What one comment says against a value that was read before it. */
export function doubtInComment(read: Read, comment: string, items: readonly Item[]): Doubt | null {
  const { item, to, known = [] } = read;
  const names = (sentence: string, value: ParamValue) => sentence.split(/[^\w.-]+/).some((word) => word.replace(/\.$/, '') === String(value));
  // "Please take 9.2.2 instead" is about what the sentence before it named.
  let meant = true;
  const about = sentencesOf(comment, true)
    .map((raw) => ({ sentence: plain(raw), quote: raw.trim().slice(0, 240) }))
    .filter(({ sentence }) => {
      if (isAbout(item, sentence) || names(sentence, to)) meant = true;
      else if (aboutOthers(item, items, sentence) || known.some((v) => names(sentence, v))) meant = false;
      return meant && sentence.trim() !== '';
    });
  for (const { sentence, quote } of about) {
    const [other] = otherValues(read, sentence);
    if (other !== undefined) return { why: `A later comment speaks of ${withUnit(other, read.item.kind === 'parameter' ? read.item.def.unit : undefined)}.`, quote };
  }
  const against = about.find(({ sentence }) => WITHDRAWN.test(sentence) || ((isAbout(item, sentence) || names(sentence, to)) && (NEGATED.test(sentence) || STAYS.test(sentence))) || (names(sentence, to) && /\bor\b/i.test(sentence)));
  return against ? { why: 'A later comment puts it in doubt.', quote: against.quote } : null;
}
