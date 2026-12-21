import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, ButtonGroup, Heading, Inline, SectionMessage, Spinner, Stack, Text, useProductContext, xcss } from '@forge/react';
import { updateFromLocation } from '../view/location';
import { api, failed, type UpdateSummary } from './api';
import { Approvals } from './Approvals';
import { Overview } from './Overview';
import { SetupCard } from './SetupCard';
import { SpacePicker } from './SpacePicker';
import { UpdatePanel } from './UpdatePanel';

const pageStyle = xcss({ maxWidth: '1200px', padding: 'space.200' });

type View = 'update' | 'all' | 'approvals';
const VIEWS: Array<[View, string]> = [
  ['update', 'One update'],
  ['all', 'All updates'],
  ['approvals', 'Approvals'],
];

function App() {
  const [updates, setUpdates] = useState<UpdateSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const context = useProductContext();
  const extension = context?.extension as { location?: string; project?: { id?: string } } | undefined;
  const location = extension?.location;
  const inSpace = Boolean(extension?.project?.id);
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<View>('update');
  const [chosen, setChosen] = useState<string | null>(null);
  const [asked, setAsked] = useState<string[] | null>(null);
  const selected = chosen ?? updateFromLocation(location, updates);
  // With an update on the page, the answer is the title, and the space matters only for the next work item.
  const loaded = updates.some((u) => u.stored);
  const spacePicker = context && !inSpace && <SpacePicker value={picked} issueKeys={updates.map((u) => u.issueKey)} onChange={setPicked} />;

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
      <Stack space="space.200">
        {!(loaded && view === 'update') && <Heading size="large">Which braking tests still count after this software change?</Heading>}
        {!loaded && spacePicker}
        {context && (
          <SetupCard updates={updates} space={inSpace ? null : (picked ?? 'none')} onReady={onReady} onLoaded={() => void refresh()} />
        )}
        {error && (
          <SectionMessage appearance="error" title="Updates could not be read">
            <Text>{error}</Text>
          </SectionMessage>
        )}
        {context && (
          <Inline>
            <ButtonGroup label="Warrant pages">
              {VIEWS.map(([key, label]) => (
                <Button
                  key={key}
                  isSelected={view === key}
                  onClick={() => {
                    setAsked(null);
                    setView(key);
                  }}
                >
                  {label}
                </Button>
              ))}
            </ButtonGroup>
          </Inline>
        )}
        {view === 'update' && updates.length === 0 && !error && (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" label="Reading the updates" />
            <Text>Reading the updates…</Text>
          </Inline>
        )}
        {view === 'update' && updates.length > 0 && context && (
          <UpdatePanel
            updates={updates}
            selected={selected}
            onSelect={setChosen}
            ready={ready}
            spaceId={inSpace ? null : picked}
            spaceMissing={!inSpace && picked === null}
            onChanged={() => void refresh()}
            onRelease={(ids) => {
              setAsked(ids);
              setView('all');
            }}
          />
        )}
        {view === 'all' && (
          <Overview
            // Read before the database is ready, the list would stay empty.
            key={ready ? 'ready' : 'setting up'}
            onOpen={(id) => {
              setChosen(id);
              setView('update');
            }}
            release={{
              asked,
              spaceId: inSpace ? null : picked,
              spaceMissing: !inSpace && picked === null,
              onCreated: (id) => {
                void refresh();
                setChosen(id);
                setView('update');
              },
            }}
          />
        )}
        {view === 'approvals' && (
          <Approvals
            spaceId={inSpace ? null : picked}
            ready={ready}
            onUpdate={(id) => {
              void refresh();
              setChosen(id);
              setView('update');
            }}
          />
        )}
        {loaded && spacePicker}
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
