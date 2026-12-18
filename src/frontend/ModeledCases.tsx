import React from 'react';
import { DynamicTable, Heading, Stack, Strong, Text } from '@forge/react';
import { MODELED_CASES, R152_SOURCE, closingSpeed, impactSpeedLimit } from '../engine/regulation';
import type { TestCase } from '../engine/types';

const speed = (s: { nominal: number; plus: number; minus: number }) =>
  `${s.nominal} km/h (+${s.plus}/−${s.minus})`;

function limitAtNominal(c: TestCase): string {
  const closing = closingSpeed(c.subjectSpeed.nominal, c.targetSpeed ? c.targetSpeed.nominal : null);
  const limit = impactSpeedLimit(closing, c.load);
  return limit === null ? '—' : `${limit} km/h at ${closing} km/h closing`;
}

export function ModeledCases() {
  const head = {
    cells: [
      { key: 'scenario', content: 'Scenario' },
      { key: 'load', content: 'Load state' },
      { key: 'subject', content: 'Subject speed' },
      { key: 'target', content: 'Target speed' },
      { key: 'limit', content: 'Impact-speed limit' },
      { key: 'para', content: 'Paragraphs' },
    ],
  };
  const rows = MODELED_CASES.map((c) => ({
    key: c.id,
    cells: [
      { key: 'scenario', content: c.scenario === 'stationary-car' ? 'Stationary car' : 'Moving car' },
      { key: 'load', content: c.load === 'max-mass' ? 'Maximum mass' : 'Mass in running order' },
      { key: 'subject', content: speed(c.subjectSpeed) },
      { key: 'target', content: c.targetSpeed ? speed(c.targetSpeed) : 'Stationary' },
      { key: 'limit', content: limitAtNominal(c) },
      { key: 'para', content: c.paragraphs.join(', ') },
    ],
  }));
  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="small">Words used here</Heading>
        <Text>
          <Strong>Case:</Strong> one test the regulation asks for: a target, a speed and how heavily the car is loaded.
          Each case needs two passing runs, so ten cases make twenty runs.
        </Text>
        <Text>
          <Strong>Maximum mass and running order:</Strong> the car fully loaded, and the car ready to drive with almost
          nothing in it.
        </Text>
        <Text>
          <Strong>Keeps evidence:</Strong> two earlier passing runs were driven with exactly the new braking values.
        </Text>
        <Text>
          <Strong>Keeps, by assumption:</Strong> one value differs, and a named engineer accepted that results do not change
          within a stated range (EQ-1, EQ-2). Assumptions never combine, and one ends when a run on the new value fails.
        </Text>
        <Text>
          <Strong>On hold:</Strong> a run that counts for the case failed, and nobody has documented why.
        </Text>
        <Text>
          <Strong>RXSWIN:</Strong> the software number UN R156 uses to tie a car's software to its approval.
        </Text>
      </Stack>
      <Stack space="space.050">
        <Heading size="small">The ten cases</Heading>
        <Text>
          Car-to-car tests for passenger cars from {R152_SOURCE}, the edition the sample approval was granted to. A run passes
          only if every check does: impact speed, warning timing, warning modes, braking demand and activation.
        </Text>
      </Stack>
      <DynamicTable head={head} rows={rows} />
    </Stack>
  );
}
