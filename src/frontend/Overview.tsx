import React, { useCallback, useEffect, useState } from 'react';
import { Button, DynamicTable, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { OverviewRow } from '../updates/overview';
import { api, failed, message } from './api';
import { JiraWork } from './JiraWork';
import { Release } from './Release';
import { Stats } from './Stat';

const ASSESSMENT = {
  current: { label: 'Current', appearance: 'success' },
  'out-of-date': { label: 'Out of date', appearance: 'warning' },
  superseded: { label: 'Superseded', appearance: 'neutral' },
} as const;

/** Every update the viewer can open, with its answer. Also the dashboard widget. */
export function Overview({
  onOpen,
  compact = false,
  release,
}: {
  onOpen?: (updateId: string) => void;
  compact?: boolean;
  /** Shows the release check below the table. */
  release?: { asked: string[] | null; spaceId: string | null; spaceMissing: boolean; onCreated: (updateId: string) => void };
}) {
  const [rows, setRows] = useState<OverviewRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** Updates of a planned release to look at more closely. */
  const [look, setLook] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await api.getOverview();
      if (failed(r)) setError(r.error);
      else {
        setRows(r.rows);
        setTotal(r.total);
      }
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <SectionMessage appearance="error" title="The updates could not be read">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!rows) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Deciding every update" />
        <Text>Deciding every update…</Text>
      </Inline>
    );
  }
  if (rows.length === 0) {
    return (
      <Stack space="space.200">
        <Text>No update is tracked yet. Load the sample, or set up an approval and assess a change.</Text>
        {release && <JiraWork spaceId={release.spaceId} onLook={setLook} />}
      </Stack>
    );
  }

  const open = rows.filter((r) => !r.settled).length;
  const several = new Set(rows.map((r) => r.approvalId)).size > 1;
  const head = {
    cells: [
      { key: 'update', content: 'Update', isSortable: true },
      { key: 'change', content: 'Change' },
      ...(several && !compact ? [{ key: 'approval', content: 'Approval' }] : []),
      { key: 'kept', content: 'Still counts', isSortable: true },
      { key: 'runs', content: 'New runs', isSortable: true },
      { key: 'hold', content: 'On hold', isSortable: true },
      { key: 'assessment', content: 'Assessment' },
      ...(onOpen ? [{ key: 'open', content: '' }] : []),
    ],
  };
  return (
    <Stack space="space.200">
      {/* Asked for from an update: the answer comes first, the table after it. */}
      {release?.asked && <Release rows={rows} {...release} />}
      {!compact && <Heading size="medium">All software updates</Heading>}
      <Stats
        items={[
          { value: String(total), label: total === 1 ? 'update' : 'updates' },
          { value: String(open), label: 'not finished' },
          { value: String(rows.reduce((n, r) => n + r.runsNeeded, 0)), label: 'new runs to drive' },
          { value: String(rows.reduce((n, r) => n + r.onHold, 0)), label: 'tests on hold' },
        ]}
      />
      <DynamicTable
        head={head}
        rowsPerPage={compact ? 8 : 20}
        rows={rows.map((r) => ({
          key: r.updateId,
          cells: [
            {
              key: r.updateId,
              content: (
                <Stack>
                  <Text weight="medium">
                    {r.updateId} · {r.summary}
                  </Text>
                  <Text>
                    <Link href={`/browse/${r.issueKey}`}>{r.issueKey}</Link> · revision {r.revision}
                  </Text>
                </Stack>
              ),
            },
            { key: 'change', content: r.change },
            ...(several && !compact ? [{ key: r.approvalName, content: r.approvalName }] : []),
            { key: r.kept / r.total, content: `${r.kept} of ${r.total}` },
            { key: r.runsNeeded, content: String(r.runsNeeded) },
            { key: r.onHold, content: r.onHold > 0 ? <Lozenge appearance="removed">{String(r.onHold)}</Lozenge> : '0' },
            {
              key: 'assessment',
              content: r.assessment ? (
                <Lozenge appearance={ASSESSMENT[r.assessment.status].appearance}>{ASSESSMENT[r.assessment.status].label}</Lozenge>
              ) : (
                'None yet'
              ),
            },
            ...(onOpen
              ? [
                  {
                    key: 'open',
                    content: (
                      <Button aria-label={`Open ${r.updateId}`} onClick={() => onOpen(r.updateId)}>
                        Open
                      </Button>
                    ),
                  },
                ]
              : []),
          ],
        }))}
      />
      {total > rows.length && (
        <Text>
          The table and the other numbers cover the newest {rows.length} of {total} updates.
        </Text>
      )}
      <Text>Finished means that every test still counts and the saved UN R156 assessment is current.</Text>
      {release && <JiraWork spaceId={release.spaceId} onLook={setLook} />}
      {release && !release.asked && rows.length > 1 && <Release key={look?.join(' ')} rows={rows} {...release} asked={look} />}
    </Stack>
  );
}
