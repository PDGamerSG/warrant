import React from 'react';
import { DynamicTable, Heading, Stack, Strong, Text } from '@forge/react';
import { SCENARIO_LABEL, limitFor, regulationOf, sourceOf } from '../engine/regulation';
import type { TestCase } from '../engine/types';

const speed = (s: { nominal: number; plus: number; minus: number }) =>
  `${s.nominal} km/h (+${s.plus}/−${s.minus})`;

function limitAtNominal(c: TestCase): string {
  const limit = limitFor(c, { subjectSpeed: c.subjectSpeed.nominal, targetSpeed: c.targetSpeed?.nominal ?? null });
  return limit === null ? '—' : limit === 0 ? 'no impact' : `${limit} km/h`;
}

/** The words on the page, and the cases of the approval on it. */
export function ModeledCases({ cases }: { cases: TestCase[] }) {
  const source = sourceOf(regulationOf(cases[0]?.category ?? 'M1'));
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
  const rows = cases.map((c) => ({
    key: c.id,
    cells: [
      { key: 'scenario', content: SCENARIO_LABEL[c.scenario] },
      { key: 'load', content: c.load === 'max-mass' ? 'Fully loaded' : 'Driver only' },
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
          <Strong>Approval:</Strong> before a vehicle may be sold, an authority accepts proof that it passes the tests of a regulation. Here these are the
          emergency-braking tests.
        </Text>
        <Text>
          <Strong>Test and run:</Strong> a test is one thing the regulation asks for: a target, a speed and a load. A run is one
          drive. Each test needs two passing runs.
        </Text>
        <Text>
          <Strong>Fully loaded and driver only:</Strong> the vehicle at its maximum mass, and the vehicle in what the regulation calls
          running order: ready to drive with almost nothing in it.
        </Text>
        <Text>
          <Strong>Still counts:</Strong> two earlier passing runs were driven with exactly the new braking values.
        </Text>
        <Text>
          <Strong>Still counts, by assumption:</Strong> one value differs, and a named engineer accepted that results do not change
          within a stated range (EQ-1, EQ-2). Assumptions never combine, and one ends when a run on the new value fails.
        </Text>
        <Text>
          <Strong>On hold:</Strong> a run that counts for the test failed and nobody has documented why, or two runs failed.
        </Text>
        <Text>
          <Strong>RXSWIN:</Strong> the software number UN R156 uses to tie a car's software to its approval.
        </Text>
      </Stack>
      <Stack space="space.050">
        <Heading size="small">The {cases.length} tests of this approval</Heading>
        <Text>
          From {source}. A run passes only if every check does: impact speed, warning timing, warning modes, braking demand and
          activation. For approvals you set up yourself, Warrant has every performance test of UN R152 for cars and vans, and of
          UN R131 for trucks and buses.
        </Text>
      </Stack>
      <DynamicTable label="Tests of this approval" head={head} rows={rows} />
    </Stack>
  );
}
