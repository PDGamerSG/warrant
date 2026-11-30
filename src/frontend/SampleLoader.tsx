import React, { useCallback, useEffect, useState } from 'react';
import { Button, Inline, Link, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { PreflightResult } from '../jira/preflight';
import type { LoadOutcome } from '../sample/loader';
import { api, failed, type UpdateSummary } from './api';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export function SampleLoader({ updates, onLoaded }: { updates: UpdateSummary[]; onLoaded: () => void }) {
  const [preflight, setPreflight] = useState<PreflightResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .getPreflight()
      .then((r) => (failed(r) ? setError(r.error) : setPreflight(r.preflight)))
      .catch((e: unknown) => setError(message(e)));
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.loadSample();
      if (failed(r)) setError(r.error);
      else setPending(r.outcomes.filter((o: LoadOutcome) => o.state === 'pending-resolution').map((o) => o.updateId));
      onLoaded();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }, [onLoaded]);

  const stored = updates.filter((u) => u.stored && u.issueKey);
  const allLoaded = updates.length > 0 && stored.length === updates.length;

  if (allLoaded) {
    return (
      <SectionMessage appearance="success" title="Sample loaded">
        <Inline space="space.100" shouldWrap>
          {stored.map((u) => (
            <Text key={u.id}>
              {u.id} is <Link href={`/browse/${u.issueKey}`}>{u.issueKey ?? ''}</Link>.
            </Text>
          ))}
        </Inline>
      </SectionMessage>
    );
  }

  if (error && !preflight) {
    return (
      <SectionMessage appearance="error" title="Warrant could not check this space">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!preflight) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Checking this space" />
        <Text>Checking where Warrant can create issues…</Text>
      </Inline>
    );
  }

  if (!preflight.ready) {
    return (
      <SectionMessage appearance="warning" title={`Warrant cannot create issues in ${preflight.projectKey}`}>
        <Text>{preflight.reason}</Text>
      </SectionMessage>
    );
  }

  const { plan } = preflight;
  return (
    <SectionMessage appearance="information" title="Load the sample">
      <Stack space="space.100">
        <Text>
          Warrant will create two update issues, U-101 and U-102, in {plan.projectKey} ({plan.projectName}) as{' '}
          {plan.issueTypeName}. Required fields found: {plan.requiredFields.join(', ')}. The approval, the ten cases
          and the test runs come from a bundled sample.
        </Text>
        {pending.length > 0 && (
          <Text>
            Jira has not confirmed {pending.join(' and ')} yet. Retry in a minute; Warrant never creates an issue twice.
          </Text>
        )}
        {error && <Text>{error}</Text>}
        <Inline space="space.100">
          <Button appearance="primary" onClick={() => void load()} isDisabled={busy}>
            {busy ? 'Loading…' : pending.length > 0 || stored.length > 0 ? 'Retry' : 'Load sample'}
          </Button>
        </Inline>
      </Stack>
    </SectionMessage>
  );
}
