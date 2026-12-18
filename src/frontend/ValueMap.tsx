import React from 'react';
import { DynamicTable, Heading, Inline, Lozenge, Stack, StackBarChart, Strong, Text } from '@forge/react';
import { rangeText } from '../view/format';
import type { MapView } from '../view/map-view';

/** Every value range of the changed parameter, with the evidence it keeps and the runs it needs. */
export function ValueMap({ map }: { map: MapView }) {
  const head = {
    cells: [
      { key: 'range', content: `${map.parameter} (${map.unit})` },
      { key: 'supported', content: 'Keep evidence' },
      { key: 'needs', content: 'Need new runs' },
      { key: 'hold', content: 'On hold' },
      { key: 'runs', content: 'New runs needed' },
    ],
  };
  const rows = map.segments.map((s) => ({
    key: s.label,
    cells: [
      {
        key: 'range',
        content: (
          <Inline space="space.100" alignBlock="center">
            <Text>{rangeText(s, map.unit)}</Text>
            {s.marks.map((m) => (
              <Lozenge key={m} appearance={m === 'Proposed' ? 'information' : 'neutral'}>
                {m}
              </Lozenge>
            ))}
          </Inline>
        ),
      },
      { key: 'supported', content: String(s.supported) },
      { key: 'needs', content: String(s.needsEvidence) },
      { key: 'hold', content: String(s.onHold) },
      { key: 'runs', content: String(s.runsNeeded) },
    ],
  }));

  return (
    <Stack space="space.150">
      <Stack space="space.050">
        <Heading size="small">What each value of {map.parameter} keeps</Heading>
        {map.fewestText && (
          <Text>
            <Strong>{map.fewestText}</Strong>
          </Text>
        )}
        <Text>
          The ranges are exact, not sampled: the answer can only change at a value a run was driven with, or at the edge
          of an assumption. This counts test runs. It does not say which value is right for the vehicle.
        </Text>
      </Stack>
      <StackBarChart
        data={map.chart}
        xAccessor="range"
        yAccessor="cases"
        colorAccessor="state"
        height={260}
        hideMenu
        colorPalette={[
          { key: 'Keeps evidence', value: '#4BCE97' },
          { key: 'Needs new runs', value: '#F5CD47' },
          { key: 'On hold', value: '#F87168' },
        ]}
      />
      <DynamicTable head={head} rows={rows} />
    </Stack>
  );
}
