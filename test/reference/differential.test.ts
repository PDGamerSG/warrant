import { describe, expect, it } from 'vitest';
import { evaluateUpdate } from '../../src/engine/evaluate';
import { referenceCase } from './reference';
import { scenario } from './scenarios';

const SCENARIOS = 10_000;

describe('the engine against a second implementation of the rule', () => {
  it.each(['UN R152', 'UN R131'] as const)(`agrees on every case of ${SCENARIOS} random scenarios under %s`, (regulation) => {
    const disagreements: string[] = [];
    const seen = new Map<string, number>();
    let decisions = 0;
    let falseCarryForwards = 0;

    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const input = scenario(seed, regulation);
      for (const actual of evaluateUpdate(input).cases) {
        const expected = referenceCase(input, actual.caseId);
        decisions += 1;
        const reason = actual.reason ?? actual.holdReason ?? null;
        const label = `${actual.state}${reason ? `:${reason}` : ''}`;
        seen.set(label, (seen.get(label) ?? 0) + 1);
        if (actual.state !== expected.state || reason !== expected.reason || actual.runsNeeded !== expected.runsNeeded) {
          disagreements.push(`seed ${seed} ${actual.caseId}: engine ${label}, ${actual.runsNeeded} runs, reference ${expected.state}:${expected.reason} ${expected.runsNeeded} runs`);
          if (actual.state.startsWith('carried') && !expected.state.startsWith('carried')) falseCarryForwards += 1;
        }
      }
    }

    console.log(`differential, ${regulation}: ${decisions} decisions, ${disagreements.length} disagreements`, Object.fromEntries([...seen].sort()));
    expect(disagreements.slice(0, 10)).toEqual([]);
    expect(falseCarryForwards).toBe(0);
    // Every state and every reason must actually come up, or the agreement says little.
    expect([...seen.keys()].sort()).toEqual([
      'carried-forward',
      'carried-forward-under-assumption',
      'evidence-restricted',
      'needs-evidence:assumption-baseline-mismatch',
      'needs-evidence:assumption-has-failures',
      'needs-evidence:component-changed',
      'needs-evidence:failed-on-new-values',
      'needs-evidence:multiple-parameters-changed',
      'needs-evidence:no-assumption-for-case',
      'needs-evidence:no-compatible-evidence',
      'needs-evidence:outside-assumption-range',
      'needs-evidence:passes-before-failure',
      'needs-evidence:second-run-needed',
      'on-hold:failed-twice',
      'on-hold:unresolved-failure',
      'unable-to-verify',
    ]);
  }, 60_000);
});
