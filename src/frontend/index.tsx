import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  SectionMessage,
  SectionMessageAction,
  Spinner,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { api } from './api';
import { MODELED_CASES, R152_SOURCE, closingSpeed, impactSpeedLimit } from '../engine/regulation';
import type { SchemaReport } from '../setup/schema';
import type { TestCase } from '../engine/types';

const pageStyle = xcss({ maxWidth: '1080px', padding: 'space.200' });

const speed = (s: { nominal: number; plus: number; minus: number }) =>
  `${s.nominal} km/h (+${s.plus}/−${s.minus})`;

function limitAtNominal(c: TestCase): string {
  const closing = closingSpeed(c.subjectSpeed.nominal, c.targetSpeed ? c.targetSpeed.nominal : null);
  const limit = impactSpeedLimit(closing, c.load);
  return limit === null ? '—' : `${limit} km/h at ${closing} km/h closing`;
}

function SetupCard() {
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
      <SectionMessage appearance="success" title="Database ready">
        <Text>
          All {schema.required} setup steps are applied.
        </Text>
      </SectionMessage>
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

function ModeledCases() {
  const head = {
    cells: [
      { key: 'scenario', content: 'Scenario' },
      { key: 'load', content: 'Load state' },
      { key: 'subject', content: 'Subject speed' },
      { key: 'target', content: 'Target speed' },
      { key: 'limit', content: 'Impact-speed limit' },
      { key: 'para', content: 'Paragraphs' },
    ],
  };
  const rows = MODELED_CASES.map((c) => ({
    key: c.id,
    cells: [
      { key: 'scenario', content: c.scenario === 'stationary-car' ? 'Stationary car' : 'Moving car' },
      { key: 'load', content: c.load === 'max-mass' ? 'Maximum mass' : 'Mass in running order' },
      { key: 'subject', content: speed(c.subjectSpeed) },
      { key: 'target', content: c.targetSpeed ? speed(c.targetSpeed) : 'Stationary' },
      { key: 'limit', content: limitAtNominal(c) },
      { key: 'para', content: c.paragraphs.join(', ') },
    ],
  }));
  return (
    <Stack space="space.100">
      <Heading size="small">Modeled R152 cases</Heading>
      <Text>
        M1 car-to-car cases from {R152_SOURCE}. Each case needs two passing runs that pass every check: impact speed,
        warning timing, warning modes, braking demand and activation.
      </Text>
      <DynamicTable caption="Modeled R152 cases" head={head} rows={rows} />
    </Stack>
  );
}

function App() {
  return (
    <Box xcss={pageStyle}>
      <Stack space="space.300">
        <Stack space="space.050">
          <Heading size="large">Warrant</Heading>
          <Text>Which braking tests still count after this software change?</Text>
        </Stack>
        <SetupCard />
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
