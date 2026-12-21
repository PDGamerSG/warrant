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
}

const CONDITION = /\b(?:if(?!\s+(?:possible|needed|necessary))|unless|provided that|in case|depend(?:s|ing) on|subject to|as soon as(?!\s+possible)|once(?!\s+(?:more|again)))\b/i;
const REQUEST = /\bplease\b|\b(?:could|can|would|will) (?:you|someone|somebody|anyone)\b/i;
const CONSIDERED = /\b(?:maybe|perhaps|might|idea|options?|considering|thinking (?:about|of)|what if|nice to have|long[- ]term|some ?day|(?:for|under|to) discuss(?:ion)?|to be discussed|undecided)\b/i;
const TAKES_BACK = /\b(?:do not|don't|never|must not|mustn't|should not|shouldn't|cannot|can't)\b[^,;]*\b(?:take|use|install|integrate|merge|apply|implement|deploy|include|change)\b[^,;]*\b(?:this|that|it|one|them)\b/i;
const APPROVED_STAYS = /\b(?:stay|remain|keep|back|return|revert)\w*\b.*\b(?:approved|released|current|previous|old)\s+(?:values?|settings?|versions?|software)\b/i;
const ONLY_FOR = /\b(?:was|were|is|are)\s+(?:meant\s+)?only\s+for\b/i;
const THE_REST = /\b(?:else|others?|rest|remaining)\b/i;
const DECIDES = /\b(?:agreed?|enough|final|instead|rather|decided|better|prefer|let's|we take|go (?:for|with)|should be|correct(?:ion|ed)?)\b/i;
const WITHDRAWN =
  /\b(?:ignore|obsolete|never mind|postpon\w*|abandon\w*|on hold|hold off|wait|typo|mistake|wrong|revert\w*|undo|disagree|no longer|any ?more|before anybody|(?:cancel|withdr[ae]w|reject|declin)\w*)\b|\b(?:not|no|cannot|[a-z]+n't)\s+(?:need\w*|want\w*|agree\w*|do|change|take|implement|use)\b|\b(?:take|taken|leave|move|moved)\b.*\bout\b|\b(?:out of|not part of) this (?:ticket|issue|request|work item)\b|\b(?:moved?|now) (?:to|in) (?:[A-Z][A-Z0-9]+-\d+|another|a separate|its own)|\bhandled (?:there|separately|elsewhere)\b/i;

const numeric = (x: ParamValue | null): x is number => typeof x === 'number';

/** Whether a sentence is only about something else that the approval names. */
const aboutOthers = (item: Item, items: readonly Item[], sentence: string) => !isAbout(item, sentence) && items.some((x) => x !== item && isAbout(x, sentence));

/** Values other than the read one. The approved value says nothing new, unless the sentence wants to stay with it. */
function otherValues({ item, to, approved }: Read, sentence: string, inComment: boolean): ParamValue[] {
  const values: ParamValue[] =
    item.kind === 'component'
      ? versionsIn(sentence)
      : looseNumbersFor(sentence, item.def.unit, item.def.tryable ?? { lo: 0, hi: 0 });
  return values.filter((v) => v !== to && (v !== approved || (inComment && STAYS.test(sentence))));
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

/** What the request itself says against a value read from the sentence at `at`. */
export function doubtInText(read: Read, sentences: readonly string[], at: number, items: readonly Item[]): Doubt | null {
  const { item, to, approved } = read;
  const said = sentences[at]!;
  const doubt = (why: string, quote = said): Doubt => ({ why, quote: quote.trim().slice(0, 240) });
  if (CONDITION.test(plain(said))) return doubt('The text makes it depend on something.');
  if (CONSIDERED.test(said)) return doubt('The text only considers it.');
  if (said.includes('?') && !REQUEST.test(said)) return doubt('The text only asks about it.');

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
    if (TAKES_BACK.test(sentence)) return doubt('The text says that it should not be used.', raw);
    if ((APPROVED_STAYS.test(sentence) || ONLY_FOR.test(sentence)) && !THE_REST.test(sentence)) return doubt('The text says that the approved values stay.', raw);
    const [other] = isAbout(item, sentence) || DECIDES.test(sentence) ? otherValues(read, sentence, false) : [];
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

/** What one comment says against a value that was read before it. */
export function doubtInComment(read: Read, comment: string, items: readonly Item[]): Doubt | null {
  const about = sentencesOf(comment, true)
    .map((raw) => ({ sentence: plain(raw), quote: raw.trim().slice(0, 240) }))
    .filter(({ sentence }) => sentence.trim() !== '' && !aboutOthers(read.item, items, sentence));
  for (const { sentence, quote } of about) {
    const [other] = otherValues(read, sentence, true);
    if (other !== undefined) return { why: `A later comment speaks of ${withUnit(other, read.item.kind === 'parameter' ? read.item.def.unit : undefined)}.`, quote };
  }
  const against = about.find(({ sentence }) => WITHDRAWN.test(sentence) || (isAbout(read.item, sentence) && (NEGATED.test(sentence) || STAYS.test(sentence))));
  return against ? { why: 'A later comment puts it in doubt.', quote: against.quote } : null;
}
