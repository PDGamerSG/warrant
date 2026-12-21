import React, { useState } from 'react';
import { Button, DynamicTable, Stack, Strong, Text } from '@forge/react';
import type { FleetRow } from '../updates/fleet';
import { api, message } from './api';

/** The same change on the other vehicles: one row for each approval, also where it means nothing. */
export function Fleet({
  rows,
  spaceId,
  onCreated,
}: {
  rows: FleetRow[];
  /** Null inside a space. Undefined where a new update cannot be created from here. */
  spaceId?: string | null;
  onCreated?: (updateId: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** By approval: the update a lost answer of Jira left unfinished, so that a second press finishes it. */
  const [pending, setPending] = useState<Record<string, string>>({});
  if (rows.length === 0) return null;

  const assess = async (row: FleetRow) => {
    setBusy(row.approvalId);
    setError(null);
    try {
      const edits = Object.fromEntries(Object.entries(row.edits).map(([k, v]) => [k, String(v)]));
      const r = await api.createUpdate({ approvalId: row.approvalId, title: '', edits, components: row.components, retryOf: pending[row.approvalId] ?? null, spaceId: spaceId ?? null });
      if (r.ok) onCreated?.(r.updateId);
      else {
        setError(r.error);
        const unfinished = r.pending;
        if (unfinished) setPending((p) => ({ ...p, [row.approvalId]: unfinished }));
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const answer = (r: FleetRow) => {
    if (r.found === 'already-there') return 'Already has this value. Nothing changes there.';
    const gap = r.missing.length > 0 ? `It has nothing called ${r.missing.map((m) => `"${m}"`).join(' or ')}. Check whether it does the same under another name.` : '';
    if (!r.answer) return gap;
    const { kept, total, runsNeeded } = r.answer;
    return `${kept} of ${total} tests still count, ${runsNeeded} new ${runsNeeded === 1 ? 'run' : 'runs'}. ${gap}`.trim();
  };
  return (
    <Stack space="space.050">
      <Text>
        <Strong>The same change on your other vehicles</Strong>
      </Text>
      <DynamicTable
        label="The same change on other vehicles"
        head={{
          cells: [
            { key: 'vehicle', content: 'Vehicle' },
            { key: 'answer', content: 'Answer there' },
            { key: 'state', content: 'Assessed there' },
          ],
        }}
        rows={rows.map((r) => ({
          key: r.approvalId,
          cells: [
            { key: 'vehicle', content: r.vehicle },
            { key: 'answer', content: answer(r) },
            {
              key: 'state',
              content: !r.answer ? (
                ''
              ) : r.assessedAs ? (
                `As ${r.assessedAs}`
              ) : onCreated ? (
                <Button onClick={() => void assess(r)} isDisabled={busy !== null}>
                  {busy === r.approvalId ? 'Creating…' : 'Assess it there too'}
                </Button>
              ) : (
                'Not yet'
              ),
            },
          ],
        }))}
      />
      {error && <Text>{error}</Text>}
    </Stack>
  );
}
