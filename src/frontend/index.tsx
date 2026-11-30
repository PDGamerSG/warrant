import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, { Box, SectionMessage, Stack, Text, xcss } from '@forge/react';
import { api, failed, type UpdateSummary } from './api';
import { ModeledCases } from './ModeledCases';
import { SetupCard } from './SetupCard';
import { UpdatePanel } from './UpdatePanel';

const pageStyle = xcss({ maxWidth: '1200px', padding: 'space.200' });

function App() {
  const [updates, setUpdates] = useState<UpdateSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await api.listUpdates();
      if (failed(r)) setError(r.error);
      else {
        setError(null);
        setUpdates(r.updates);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The updates could not be read.');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <Box xcss={pageStyle}>
      <Stack space="space.300">
        <Text>Which braking tests still count after this software change?</Text>
        <SetupCard updates={updates} onLoaded={() => void refresh()} />
        {error && (
          <SectionMessage appearance="error" title="Updates could not be read">
            <Text>{error}</Text>
          </SectionMessage>
        )}
        {updates.length > 0 && <UpdatePanel updates={updates} onChanged={() => void refresh()} />}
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
