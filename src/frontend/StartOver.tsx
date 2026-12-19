import React, { useState } from 'react';
import { Button, Inline, SectionMessage, Stack, Text } from '@forge/react';
import { api, message } from './api';

/** Clears what Warrant stored, after a second click. */
export function StartOver({ onDone }: { onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.startOver();
      if (result.ok) onDone();
      else setError(result.error);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <Stack space="space.100">
      {asking ? (
        <SectionMessage appearance="warning" title="Start over?">
          <Stack space="space.100">
            <Text>
              This removes the sample's updates, revisions, results, assumptions and assessments on this site, for everyone. The
              Jira work items and approvals you set up yourself stay. You can load the sample again afterwards.
            </Text>
            <Inline space="space.100">
              <Button appearance="danger" onClick={() => void reset()} isDisabled={busy}>
                {busy ? 'Removing…' : 'Remove and start over'}
              </Button>
              <Button appearance="subtle" onClick={() => setAsking(false)} isDisabled={busy}>
                Keep everything
              </Button>
            </Inline>
          </Stack>
        </SectionMessage>
      ) : (
        <Inline>
          <Button appearance="subtle" onClick={() => setAsking(true)}>
            Start over with a fresh sample
          </Button>
        </Inline>
      )}
      {error && (
        <SectionMessage appearance="error" title="Nothing was removed">
          <Text>{error}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}
