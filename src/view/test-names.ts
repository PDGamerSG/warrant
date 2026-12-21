import { listed } from './format';

/**
 * Test names for one line of text, with the speeds of alike tests together: "moving car, fully
 * loaded: 30 and 60 km/h". Twenty-two tests of a van stay readable, and none is left out.
 */
export function namedTogether(labels: readonly string[]): string {
  const speeds = new Map<string, string[]>();
  for (const label of labels) {
    const [, target, speed, load] = /^(?:Van: )?(.+), (\d+) km\/h, (.+)$/.exec(label) ?? [];
    if (!target || !speed || !load) return labels.join('; ');
    const alike = `${target[0]!.toLowerCase()}${target.slice(1)}, ${load}`;
    speeds.set(alike, [...(speeds.get(alike) ?? []), speed]);
  }
  return [...speeds].map(([alike, all]) => `${alike}: ${listed(all)} km/h`).join('; ');
}

/** Up to this many tests are named one by one on the agent's review card. */
const NAMED_ON_CARD = 6;

/**
 * Test names for the agent's review card. A language model has to copy this line word for word, and
 * it shortens a long one, so many tests are counted by target: "6 crossing pedestrian, 6 crossing
 * bicycle". The full list stands in the chat above the card.
 */
export function namedOnCard(labels: readonly string[]): string {
  if (labels.length <= NAMED_ON_CARD) return namedTogether(labels);
  const byTarget = new Map<string, number>();
  for (const label of labels) {
    const target = /^(?:Van: )?([^,]+),/.exec(label)?.[1] ?? label;
    const name = `${target[0]!.toLowerCase()}${target.slice(1)}`;
    byTarget.set(name, (byTarget.get(name) ?? 0) + 1);
  }
  return [...byTarget].map(([target, n]) => `${n} ${target}`).join(', ');
}
