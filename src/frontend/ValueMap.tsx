import React from 'react';
import { DynamicTable, Heading, Inline, Lozenge, Stack, Text } from '@forge/react';
import { rangeText } from '../view/format';
import type { MapView } from '../view/map-view';

/** Every range of the value being tried, with the evidence it keeps and the runs it needs. */
export function ValueMap({ map }: { map: MapView }) {
  const head = {
    cells: [
      { key: 'range', content: map.label },
      { key: 'keep', content: 'Cases that keep evidence' },
      { key: 'needs', content: 'Cases that need new runs' },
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
      { key: 'keep', content: String(s.supported) },
      { key: 'needs', content: String(s.needsEvidence) },
      { key: 'hold', content: String(s.onHold) },
      { key: 'runs', content: String(s.runsNeeded) },
    ],
  }));

  return (
    <Stack space="space.150">
      <Heading size="small">Every {map.label.toLowerCase()}, exactly</Heading>
      <Text>
        These ranges are exact, not sampled: the answer can only change at a value a run was driven with, or at the edge of an
        assumption. This counts test runs. It does not say which value is right for the vehicle.
      </Text>
      <DynamicTable head={head} rows={rows} />
    </Stack>
  );
}
