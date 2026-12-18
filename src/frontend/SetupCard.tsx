import React, { useCallback, useEffect, useState } from 'react';
import { Button, Inline, SectionMessage, SectionMessageAction, Spinner, Stack, Text } from '@forge/react';
import { api, type UpdateSummary } from './api';
import { SampleLoader } from './SampleLoader';
import type { SchemaReport } from '../setup/schema';

export function SetupCard({
  updates,
  space,
  onReady,
  onLoaded,
}: {
  updates: UpdateSummary[];
  /** Outside a space: the picked one, or 'none' while nothing is picked. Null inside a space. */
  space: string | null;
  /** Called once, when the database can be used. */
  onReady: () => void;
  onLoaded: () => void;
}) {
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

  // Setup runs in the background after install, so look again until it is done. Forge
  // does not start it after every upgrade, and it can give up, so ask for it again
  // when it is still unfinished after a few looks.
  const pending = schema?.state !== 'ready';
  useEffect(() => {
    void refresh();
    if (!pending) return undefined;
    let looks = 0;
    const timer = setInterval(() => {
      looks += 1;
      if (looks % 10 === 2) void api.retrySchemaSetup().catch(() => undefined);
      void refresh();
    }, 3000);
    return () => clearInterval(timer);
  }, [refresh, pending]);
  useEffect(() => {
    if (!pending) onReady();
  }, [pending, onReady]);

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

  if (schema.state === 'ready') return space === 'none' ? null : <SampleLoader updates={updates} spaceId={space} onLoaded={onLoaded} />;

  return (
    <SectionMessage appearance="information" title="Getting Warrant ready">
      <Stack space="space.100">
        <Text>
          Step {schema.applied} of {schema.required}. This runs once after install and usually takes under a minute. The
          page continues by itself.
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
