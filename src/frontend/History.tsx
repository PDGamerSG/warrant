import React, { useEffect, useState } from 'react';
import { DynamicTable, Heading, Inline, Spinner, Stack, Text } from '@forge/react';
import type { HistoryLine } from '../view/history';
import { api, failed, message } from './api';
import { Person } from './Person';

/** Who did what to an update. Read again whenever the review changes. */
export function History({ updateId, version }: { updateId: string; version: string }) {
  const [lines, setLines] = useState<HistoryLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setError(null);
    api
      .getHistory(updateId)
      .then((r) => {
        if (!current) return;
        if (failed(r)) setError(r.error);
        else setLines(r.entries);
      })
      .catch((e: unknown) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [updateId, version]);

  if (error) return <Text>{error}</Text>;
  if (!lines) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Reading the history" />
        <Text>Reading the history…</Text>
      </Inline>
    );
  }
  return (
    <Stack space="space.100">
      <Heading size="small">What happened to {updateId}</Heading>
      <DynamicTable
        emptyView={<Text>Nothing yet.</Text>}
        head={{
          cells: [
            { key: 'at', content: 'When' },
            { key: 'who', content: 'Who' },
            { key: 'what', content: 'What' },
          ],
        }}
        rowsPerPage={20}
        rows={lines.map((l, i) => ({
          key: `${l.at}-${i}`,
          cells: [
            { key: 'at', content: l.at },
            { key: 'who', content: <Person accountId={l.actor} /> },
            { key: 'what', content: l.text },
          ],
        }))}
      />
    </Stack>
  );
}
