import React, { useEffect, useState } from 'react';
import { Button, DynamicTable, Heading, Inline, Label, Link, List, ListItem, SectionMessage, Select, Spinner, Stack, Text } from '@forge/react';
import type { OverviewRow } from '../updates/overview';
import type { ReleaseView } from '../updates/release';
import { api, message } from './api';

type Option = { label: string; value: string };
type Row = Pick<OverviewRow, 'updateId' | 'summary' | 'approvalId'>;

/** The updates to start with: the asked ones, or all of the approval that has the most. */
function startWith(rows: Row[], asked: string[] | null): string[] {
  if (asked) return asked;
  const byApproval = new Map<string, string[]>();
  for (const r of rows) byApproval.set(r.approvalId, [...(byApproval.get(r.approvalId) ?? []), r.updateId]);
  const [most] = [...byApproval.values()].sort((a, b) => b.length - a.length);
  return most && most.length > 1 ? most.slice(0, 5) : [];
}

const runs = (n: number) => `${n} new ${n === 1 ? 'run' : 'runs'}`;

/** What several updates come to when one car gets them all. */
export function Release({
  rows,
  asked,
  spaceId,
  spaceMissing,
  onCreated,
}: {
  rows: Row[];
  /** Updates another page asked to check. */
  asked: string[] | null;
  spaceId: string | null;
  spaceMissing: boolean;
  onCreated: (updateId: string) => void;
}) {
  const [ids, setIds] = useState<string[]>(() => startWith(rows, asked));
  const [release, setRelease] = useState<ReleaseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const picked = ids.join(' ');

  useEffect(() => {
    setRelease(null);
    setError(null);
    setPending(null);
    const wanted = picked.split(' ').filter(Boolean);
    if (wanted.length < 2) return undefined;
    let current = true;
    api
      .checkRelease(wanted)
      .then((r) => {
        if (!current) return;
        if (r.ok) setRelease(r.release);
        else setError(r.error);
      })
      .catch((e: unknown) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [picked]);

  const assess = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.assessRelease(ids, pending, spaceId);
      if (r.ok) onCreated(r.updateId);
      else {
        setError(r.error);
        setPending(r.pending ?? null);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  // A release is checked against one approval, so the first choice decides which updates are left.
  const approvalId = rows.find((r) => r.updateId === ids[0])?.approvalId;
  const options: Option[] = rows
    .filter((r) => !approvalId || r.approvalId === approvalId)
    .map((r) => ({ label: `${r.updateId} · ${r.summary}`, value: r.updateId }));
  const together = release?.together;

  return (
    <Stack space="space.150">
      <Stack space="space.050">
        <Heading size="medium">Several updates in one release</Heading>
        <Text>
          Every update is decided alone. A car that gets several at once carries all of their changes, and nobody has tested that
          car. Choose the updates of a release to see what is left of the evidence.
        </Text>
      </Stack>
      <Stack space="space.050">
        <Label labelFor="release-updates">Updates in the release</Label>
        <Select
          inputId="release-updates"
          isMulti
          options={options}
          value={options.filter((o) => ids.includes(o.value))}
          onChange={(chosen: Option[] | null) => setIds((chosen ?? []).map((o) => o.value))}
        />
      </Stack>
      {ids.length < 2 && <Text>Choose at least two updates of the same approval.</Text>}
      {ids.length > 1 && !release && !error && (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Deciding the release" />
          <Text>Deciding the release…</Text>
        </Inline>
      )}
      {error && (
        <SectionMessage appearance={pending ? 'warning' : 'error'} title={pending ? 'Waiting for Jira' : 'That did not work'}>
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {release && release.conflicts.length > 0 && (
        <SectionMessage appearance="error" title="These updates contradict each other">
          <Text>One car cannot have both values. Agree on one, or take an update out of the release.</Text>
          <List type="unordered">
            {release.conflicts.map((c) => (
              <ListItem key={c}>{c}</ListItem>
            ))}
          </List>
        </SectionMessage>
      )}

      {release && together && (
        <Stack space="space.150">
          <SectionMessage
            appearance={together.lost.length > 0 ? 'warning' : 'information'}
            title={`Together: ${together.kept} of ${together.total} cases keep their evidence, ${runs(together.runsNeeded)}`}
          >
            <Text>
              {together.lost.length > 0
                ? `${together.lost.length} ${together.lost.length === 1 ? 'case keeps its' : 'cases keep their'} evidence in each update alone, but not in the release.`
                : 'No case loses evidence because the updates ship together.'}{' '}
              The release changes: {together.changes.join('; ')}.
            </Text>
          </SectionMessage>
          <DynamicTable
            label="Each update alone, and the release"
            head={{
              cells: [
                { key: 'what', content: 'Update' },
                { key: 'kept', content: 'Keeps evidence' },
                { key: 'runs', content: 'New runs' },
              ],
            }}
            rows={[
              ...release.parts.map((p) => ({
                key: p.updateId,
                cells: [
                  {
                    key: 'what',
                    content: (
                      <Text>
                        {p.updateId} alone (<Link href={`/browse/${p.issueKey}`}>{p.issueKey}</Link>)
                      </Text>
                    ),
                  },
                  { key: 'kept', content: `${p.kept} of ${p.total}` },
                  { key: 'runs', content: String(p.runsNeeded) },
                ],
              })),
              {
                key: 'together',
                cells: [
                  { key: 'what', content: <Text weight="bold">All in one release</Text> },
                  { key: 'kept', content: <Text weight="bold">{`${together.kept} of ${together.total}`}</Text> },
                  { key: 'runs', content: <Text weight="bold">{String(together.runsNeeded)}</Text> },
                ],
              },
            ]}
          />
          {together.lost.length > 0 && (
            <Stack space="space.050">
              <Heading size="small">Evidence lost by shipping together</Heading>
              <List type="unordered">
                {together.lost.map((c) => (
                  <ListItem key={c.caseId}>
                    {c.caseLabel}: {c.why}
                  </ListItem>
                ))}
              </List>
            </Stack>
          )}
          <Stack space="space.050">
            <Inline>
              <Button onClick={() => void assess()} isDisabled={busy || spaceMissing}>
                {busy ? 'Creating…' : pending ? 'Try again' : 'Assess the release as one update'}
              </Button>
            </Inline>
            <Text>
              {spaceMissing
                ? 'Choose a Jira space at the top first.'
                : 'Creates a Jira work item and an update with every change above. Plan its runs and save its assessment there.'}
            </Text>
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}
