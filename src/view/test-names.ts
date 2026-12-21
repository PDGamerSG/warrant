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
