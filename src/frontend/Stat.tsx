import React from 'react';
import { Box, Heading, Inline, Stack, Text, xcss } from '@forge/react';

const tile = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'radius.medium',
  padding: 'space.150',
  minWidth: '180px',
});

export interface StatItem {
  value: string;
  label: string;
}

/** A row of headline numbers. */
export function Stats({ items }: { items: StatItem[] }) {
  return (
    <Inline space="space.150" shouldWrap rowSpace="space.100">
      {items.map((s) => (
        <Box key={s.label} xcss={tile}>
          <Stack space="space.025">
            <Heading size="large">{s.value}</Heading>
            <Text>{s.label}</Text>
          </Stack>
        </Box>
      ))}
    </Inline>
  );
}
