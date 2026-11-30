import React, { useCallback, useEffect, useState } from 'react';
import { Button, Inline, SectionMessage, SectionMessageAction, Spinner, Stack, Text } from '@forge/react';
import { api, type UpdateSummary } from './api';
import { SampleLoader } from './SampleLoader';
import type { SchemaReport } from '../setup/schema';

export function SetupCard({ updates, onLoaded }: { updates: UpdateSummary[]; onLoaded: () => void }) {
  const [schema, setSchema] = useState<SchemaReport | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setFailed(null);
    try {
      const result = await api.getSetupStatus();
      setSchema(result.schema);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : 'The setup status could not be read.');
    }
  }, []);

  const retry = useCallback(async () => {
    setBusy(true);
    try {
      await api.retrySchemaSetup();
      await refresh();
    } catch (error) {
      setFailed(error instanceof Error ? error.message : 'Setup could not be restarted.');
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (failed) {
    return (
      <SectionMessage appearance="error" title="Warrant could not read its setup status">
        <Text>{failed}</Text>
        <SectionMessageAction onClick={() => void refresh()}>Check again</SectionMessageAction>
      </SectionMessage>
    );
  }

  if (!schema) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Checking setup" />
        <Text>Checking setup…</Text>
      </Inline>
    );
  }

  if (schema.state === 'ready') {
    return (
      <Stack space="space.150">
        <SectionMessage appearance="success" title="Database ready">
          <Text>All {schema.required} setup steps are applied.</Text>
        </SectionMessage>
        <SampleLoader updates={updates} onLoaded={onLoaded} />
      </Stack>
    );
  }

  return (
    <SectionMessage appearance="information" title="Setting up the database">
      <Stack space="space.100">
        <Text>
          {schema.applied} of {schema.required} setup steps applied. Setup runs in the background after install and
          usually finishes within a minute.
        </Text>
        <Inline space="space.100">
          <Button appearance="primary" onClick={() => void retry()} isDisabled={busy}>
            {busy ? 'Restarting setup…' : 'Retry setup'}
          </Button>
          <Button onClick={() => void refresh()} isDisabled={busy}>
            Check again
          </Button>
        </Inline>
      </Stack>
    </SectionMessage>
  );
}
