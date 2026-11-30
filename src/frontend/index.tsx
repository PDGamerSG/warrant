import React from 'react';
import ForgeReconciler, { Box, Stack, Text, xcss } from '@forge/react';
import { ModeledCases } from './ModeledCases';
import { SetupCard } from './SetupCard';
import { UpdatePanel } from './UpdatePanel';

const pageStyle = xcss({ maxWidth: '1200px', padding: 'space.200' });

function App() {
  return (
    <Box xcss={pageStyle}>
      <Stack space="space.300">
        <Text>Which braking tests still count after this software change?</Text>
        <SetupCard />
        <UpdatePanel />
        <ModeledCases />
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
