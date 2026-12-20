import React from 'react';
import { Box, Inline, Pressable, Stack, Text, xcss } from '@forge/react';
import type { CaseState } from '../engine/types';
import type { MapRange, MapView } from '../view/map-view';
import { valueGrid } from '../view/value-grid';

const name = xcss({ width: '240px', paddingInlineEnd: 'space.100' });
const column = xcss({ width: '68px' });
const cell = xcss({ width: '68px', height: '24px', paddingBlockStart: 'space.050', borderRadius: 'radius.small' });
const head = xcss({ width: '68px', height: '28px', borderRadius: 'radius.small', padding: 'space.0', ':hover': { backgroundColor: 'color.background.neutral.hovered' } });
const chosen = xcss({ width: '68px', height: '28px', borderRadius: 'radius.small', padding: 'space.0', backgroundColor: 'color.background.selected' });
const swatch = xcss({ width: '24px', height: '24px', paddingBlockStart: 'space.050', borderRadius: 'radius.small' });

const COLOUR = {
  'carried-forward': 'color.background.accent.green.subtle',
  'carried-forward-under-assumption': 'color.background.accent.green.subtler',
  'needs-evidence': 'color.background.accent.yellow.subtler',
  'on-hold': 'color.background.accent.red.subtle',
  'evidence-restricted': 'color.background.neutral',
  'unable-to-verify': 'color.background.neutral',
} as const satisfies Record<CaseState, string>;

const LEGEND: Array<[state: CaseState, mark: string, text: string]> = [
  ['carried-forward', '✓', 'still counts'],
  ['carried-forward-under-assumption', '≈', 'still counts, by assumption'],
  ['needs-evidence', '+2', 'new runs to drive'],
  ['on-hold', '!', 'on hold: a run failed'],
];

/** Every test at every value. A column is one value or one range without any change in it. */
export function ValueGrid({
  map,
  at,
  labels,
  onPick,
}: {
  map: MapView;
  /** The column of the value being shown. */
  at: MapRange | undefined;
  labels: Map<string, string>;
  onPick: (value: number) => void;
}) {
  const grid = valueGrid(map);
  // "Van: crossing bicycle, …": the approval already says that it is a van.
  const label = (id: string) => (labels.get(id) ?? id).replace(/^Van: (.)/, (_, c: string) => c.toUpperCase());
  return (
    <Stack space="space.025">
      <Inline space="space.025" alignBlock="end">
        <Box xcss={name}>
          <Text size="small" weight="medium">
            {map.label}
            {map.unit ? ` (${map.unit})` : ''}
          </Text>
        </Box>
        {map.segments.map((s) => (
          <Pressable key={s.label} xcss={s === at ? chosen : head} onClick={() => onPick(s.sample)}>
            <Text align="center" weight={s === at ? 'bold' : 'medium'}>
              {s.label}
            </Text>
          </Pressable>
        ))}
      </Inline>
      <Inline space="space.025">
        <Box xcss={name} />
        {map.segments.map((s) => (
          <Box key={s.label} xcss={column}>
            <Text align="center" size="small" color="color.text.subtle">
              {s.marks.map((m) => m.toLowerCase()).join(', ')}
            </Text>
          </Box>
        ))}
      </Inline>
      {grid.rows.map((r) => (
        <Inline key={r.caseId} space="space.025" alignBlock="center">
          <Box xcss={name}>
            <Text size="small">{label(r.caseId)}</Text>
          </Box>
          {r.cells.map((c, i) => (
            <Box key={map.segments[i]!.label} xcss={cell} backgroundColor={COLOUR[c.state]}>
              <Inline alignInline="center">
                <Text size="small" weight={map.segments[i] === at ? 'bold' : 'regular'}>
                  {c.mark}
                </Text>
              </Inline>
            </Box>
          ))}
        </Inline>
      ))}
      <Inline space="space.025" alignBlock="center">
        <Box xcss={name}>
          <Text size="small" weight="bold">
            New runs in total
          </Text>
        </Box>
        {map.segments.map((s) => (
          <Box key={s.label} xcss={column}>
            <Inline alignInline="center">
              <Text weight="bold">{String(s.runsNeeded)}</Text>
            </Inline>
          </Box>
        ))}
      </Inline>
      {grid.same.map((s) => (
        <Text key={s.state} size="small">
          {grid.rows.length > 0 ? 'Not shown: ' : ''}
          {s.tests} tests give the same answer at every value: {s.stateLabel.toLowerCase()}.
        </Text>
      ))}
      <Inline space="space.150" shouldWrap rowSpace="space.050">
        {LEGEND.map(([state, mark, text]) => (
          <Inline key={state} space="space.050" alignBlock="center">
            <Box xcss={swatch} backgroundColor={COLOUR[state]}>
              <Inline alignInline="center">
                <Text size="small">{mark}</Text>
              </Inline>
            </Box>
            <Text size="small">{text}</Text>
          </Inline>
        ))}
      </Inline>
    </Stack>
  );
}
