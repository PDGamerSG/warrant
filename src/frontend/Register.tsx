import React, { useEffect, useState } from 'react';
import { DynamicTable, Heading, Inline, Spinner, Stack, Text } from '@forge/react';
import type { RegisterRow } from '../view/register-view';
import { api, failed, message } from './api';

/** The register of UN R156 7.1.2.3 for one approval. */
export function Register({ approvalId }: { approvalId: string }) {
  const [rows, setRows] = useState<RegisterRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setRows(null);
    setError(null);
    api
      .getRegister(approvalId)
      .then((r) => {
        if (!current) return;
        if (failed(r)) setError(r.error);
        else setRows(r.rows);
      })
      .catch((e: unknown) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [approvalId]);

  return (
    <Stack space="space.100">
      <Stack space="space.050">
        <Heading size="small">RXSWIN register</Heading>
        <Text>
          UN R156 asks for a register of the software behind every RXSWIN, before and after an update (7.1.2.3). Warrant builds
          it from the approval and from the latest saved assessment of each update.
        </Text>
      </Stack>
      {error && <Text>{error}</Text>}
      {!rows && !error && (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Reading the register" />
          <Text>Reading the register…</Text>
        </Inline>
      )}
      {rows && (
        <DynamicTable
          label="RXSWIN register"
          head={{
            cells: [
              { key: 'rxswin', content: 'RXSWIN' },
              { key: 'source', content: 'From' },
              { key: 'software', content: 'Software and braking values' },
              { key: 'integrity', content: 'Integrity data' },
              { key: 'authority', content: 'Authority' },
            ],
          }}
          rows={rows.map((r, i) => ({
            key: `${r.source}-${i}`,
            cells: [
              { key: 'rxswin', content: r.rxswin },
              { key: 'source', content: r.since ? `${r.source}, ${r.since}` : r.source },
              {
                key: 'software',
                content: (
                  <Stack>
                    <Text weight="medium">{r.build}</Text>
                    {r.changed.length > 0 && <Text>Changed: {r.changed.join('; ')}.</Text>}
                    <Text>{r.changed.length > 0 ? `All: ${r.software.join('; ')}` : r.software.join('; ')}</Text>
                    {r.notes.map((n) => (
                      <Text key={n} weight="medium">
                        {n}
                      </Text>
                    ))}
                  </Stack>
                ),
              },
              { key: 'integrity', content: r.integrityReference ?? '—' },
              { key: 'authority', content: r.authority },
            ],
          }))}
        />
      )}
      {rows?.length === 1 && <Text>No update of this approval has a saved assessment yet.</Text>}
    </Stack>
  );
}
