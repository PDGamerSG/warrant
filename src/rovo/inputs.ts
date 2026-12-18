// Turns what an agent passes in (words, issue keys, "0.9 s") into exact inputs.

import { MODELED_CASES } from '../engine/regulation';
import type { TestCase } from '../engine/types';

export interface ActionPayload {
  update?: unknown;
  case?: unknown;
  cases?: unknown;
  confirmationCode?: unknown;
  parameter?: unknown;
  value?: unknown;
  /** What Rovo adds when the chat is open beside an issue. */
  context?: { jira?: { issueKey?: unknown } };
}

export const words = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** The issue key the user is looking at, or ''. */
export const contextIssueKey = (p: ActionPayload): string => words(p.context?.jira?.issueKey);

/** A number, or text holding one number with an optional unit. NaN otherwise. */
export function numberFrom(v: unknown): number {
  if (typeof v === 'number') return v;
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*(?:s|sec|seconds?|km\/h|kph)?\s*$/i.exec(typeof v === 'string' ? v : '');
  return match ? Number(match[1]) : NaN;
}

/** "U102", "update 102" and "102" as U-102. An issue key such as KAN-2 is not an update number. */
export function updateNumber(text: string): string | undefined {
  const match = /^\s*(?:update\s*)?(?:u[\s-]*)?(\d{3,5})\s*$/i.exec(text);
  return match ? `U-${match[1]}` : undefined;
}

const PARAMETER_WORDS: Array<[key: string, words: RegExp]> = [
  ['aeb.max_speed_kph', /speed|activation/i],
  ['aeb.warn_lead_s', /warn/i],
  ['aeb.ttc_brake_s', /brak|threshold|ttc|time to collision/i],
];

/** The parameter a key or plain words such as "brake threshold" mean. */
export function matchParameter(text: string): string | undefined {
  const exact = PARAMETER_WORDS.find(([key]) => key === text.trim().toLowerCase());
  return (exact ?? PARAMETER_WORDS.find(([, re]) => re.test(text)))?.[0];
}

/** Cases that fit an id or plain words such as "moving car, 60 km/h, maximum mass". */
export function matchCases(text: string): TestCase[] {
  const t = text.toLowerCase();
  const exact = MODELED_CASES.find((c) => t.includes(c.id));
  if (exact) return [exact];

  const stationary = /stationary|standing|stopped/.test(t);
  const moving = /moving/.test(t);
  const maxMass = /\b(max|maximum|laden|loaded|gross)\b/.test(t);
  const running = /running|unladen|unloaded|empty/.test(t);
  const speeds = (t.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (!stationary && !moving && !maxMass && !running && speeds.length === 0) return [];

  return MODELED_CASES.filter(
    (c) =>
      (stationary === moving || (c.scenario === 'stationary-car') === stationary) &&
      (maxMass === running || (c.load === 'max-mass') === maxMass) &&
      (speeds.length === 0 || speeds.includes(c.subjectSpeed.nominal)),
  );
}
