import React from 'react';
import { DynamicTable, Heading, Stack, Text } from '@forge/react';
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
    <Stack space="space.100">
      <Heading size="small">Modeled R152 cases</Heading>
      <Text>
        M1 car-to-car cases from {R152_SOURCE}. Each case needs two passing runs that pass every check: impact speed,
        warning timing, warning modes, braking demand and activation.
      </Text>
      <DynamicTable head={head} rows={rows} />
    </Stack>
  );
}
