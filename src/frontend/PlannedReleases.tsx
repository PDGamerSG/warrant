import React, { useEffect, useState } from 'react';
import { Button, DynamicTable, Heading, Inline, Link, List, ListItem, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { PlannedApproval, PlannedRelease } from '../updates/planned';
import { api, failed, message } from './api';

const answer = (a: PlannedApproval) => {
  if (a.kept === null) return <Lozenge appearance="removed">No answer</Lozenge>;
  const all = a.kept === a.total;
  return <Lozenge appearance={all ? 'success' : a.lost > 0 ? 'removed' : 'inprogress'}>{`${a.kept} of ${a.total} still count`}</Lozenge>;
};

/** Every release planned in Jira, decided as one car would get it. Shows nothing where Jira has none. */
export function PlannedReleases({ spaceId, onLook }: { spaceId: string | null; onLook: (updateIds: string[]) => void }) {
  const [releases, setReleases] = useState<PlannedRelease[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api
      .getPlannedReleases(spaceId)
      .then((r) => {
        if (!current) return;
        if (failed(r)) setError(r.error);
        else {
          setReleases(r.releases);
          setMore(r.more);
        }
      })
      .catch((e: unknown) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [spaceId]);

  if (error) {
    return (
      <SectionMessage appearance="warning" title="The releases in Jira could not be read">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!releases) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Reading the releases in Jira" />
        <Text>Reading the releases in Jira…</Text>
      </Inline>
    );
  }
  if (releases.length === 0) {
    return (
      <Stack space="space.050">
        <Heading size="medium">Releases planned in Jira</Heading>
        <Text>Give work items a fix version in Jira, and Warrant decides everything in that release as one car would get it.</Text>
      </Stack>
    );
  }

  const missed = releases.flatMap((r) => r.notAssessed.map((n) => ({ ...n, release: r.name })));
  return (
    <Stack space="space.150">
      <Stack space="space.050">
        <Heading size="medium">Releases planned in Jira</Heading>
        <Text>From the fix versions of your work items. Every update in a release goes into the same car, so they are decided together.</Text>
      </Stack>
      <DynamicTable
        label="Releases planned in Jira"
        head={{
          cells: [
            { key: 'release', content: 'Release' },
            { key: 'updates', content: 'Updates in it' },
            { key: 'kept', content: 'Together' },
            { key: 'runs', content: 'New runs' },
            { key: 'lost', content: 'Lost only together' },
            { key: 'look', content: '' },
          ],
        }}
        rows={releases.flatMap((r) => [
          ...r.approvals.map((a) => ({
            key: `${r.id} ${a.approvalId}`,
            cells: [
              {
                key: 'release',
                content: (
                  <Stack>
                    <Text weight="medium">{r.name}</Text>
                    <Text>{r.date ?? 'No date'}</Text>
                  </Stack>
                ),
              },
              {
                key: 'updates',
                content: (
                  <Stack>
                    <Text>{a.updateIds.join(', ')}</Text>
                    {r.approvals.length > 1 && <Text>{a.approvalName}</Text>}
                  </Stack>
                ),
              },
              { key: 'kept', content: answer(a) },
              { key: 'runs', content: a.runsNeeded === null ? '—' : String(a.runsNeeded) },
              { key: 'lost', content: a.kept === null ? a.conflicts.join('; ') : `${a.lost} ${a.lost === 1 ? 'test' : 'tests'}` },
              {
                key: 'look',
                content:
                  a.updateIds.length > 1 ? (
                    <Button appearance="subtle" onClick={() => onLook(a.updateIds)}>
                      Show the tests
                    </Button>
                  ) : (
                    ''
                  ),
              },
            ],
          })),
        ])}
      />
      {missed.length > 0 && (
        <SectionMessage
          appearance="warning"
          title={`${missed.length} change ${missed.length === 1 ? 'request in a release was' : 'requests in these releases were'} never assessed`}
        >
          <Text>They name a braking value of an approval, and are not part of the numbers above. Open the work item and choose Assess braking tests in its ••• menu.</Text>
          <List type="unordered">
            {missed.slice(0, 10).map((m) => (
              <ListItem key={`${m.release} ${m.issueKey}`}>
                <Link href={`/browse/${m.issueKey}`}>{m.issueKey}</Link> in {m.release}: {m.summary} ({m.names.join('; ')})
              </ListItem>
            ))}
          </List>
          {missed.length > 10 && <Text>And {missed.length - 10} more.</Text>}
        </SectionMessage>
      )}
      {more && <Text>Only the 300 newest work items in planned releases were read.</Text>}
    </Stack>
  );
}
