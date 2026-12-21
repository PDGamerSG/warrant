import React from 'react';
import { Box, Text } from '@forge/react';

/** A line of text that belongs to the one above. Paragraphs side by side get a wide gap from Jira's own styles; in a box they do not. */
export const Line = ({ children, strong = false }: { children: React.ReactNode; strong?: boolean }) => (
  <Box>
    <Text weight={strong ? 'medium' : 'regular'}>{children}</Text>
  </Box>
);
