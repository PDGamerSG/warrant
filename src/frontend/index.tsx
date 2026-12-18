import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, { Box, Heading, SectionMessage, Stack, Text, useProductContext, xcss } from '@forge/react';
import { updateFromLocation } from '../view/location';
import { api, failed, type UpdateSummary } from './api';
import { SetupCard } from './SetupCard';
import { SpacePicker } from './SpacePicker';
import { UpdatePanel } from './UpdatePanel';

const pageStyle = xcss({ maxWidth: '1200px', padding: 'space.200' });

function App() {
  const [updates, setUpdates] = useState<UpdateSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const context = useProductContext();
  const extension = context?.extension as { location?: string; project?: { id?: string } } | undefined;
  const location = extension?.location;
  const inSpace = Boolean(extension?.project?.id);
  const [picked, setPicked] = useState<string | null>(null);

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

  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => {
    setReady(true);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <Box xcss={pageStyle}>
      <Stack space="space.300">
        <Heading size="large">Which braking tests still count after this software change?</Heading>
        {context && !inSpace && <SpacePicker value={picked} onChange={setPicked} />}
        {context && (
          <SetupCard updates={updates} space={inSpace ? null : (picked ?? 'none')} onReady={onReady} onLoaded={() => void refresh()} />
        )}
        {error && (
          <SectionMessage appearance="error" title="Updates could not be read">
            <Text>{error}</Text>
          </SectionMessage>
        )}
        {updates.length > 0 && context && (
          <UpdatePanel updates={updates} initialUpdate={updateFromLocation(location)} ready={ready} spaceId={inSpace ? null : picked} onChanged={() => void refresh()} />
        )}
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
