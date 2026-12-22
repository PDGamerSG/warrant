import React, { useEffect, useState } from 'react';
import { Button, DynamicTable, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { ChangeRequest, JiraWork as Work, PlannedApproval } from '../updates/jira-work';
import { api, failed, message } from './api';
import { Line } from './Line';

const runs = (n: number) => `${n} new ${n === 1 ? 'run' : 'runs'}`;

/** Green when every test counts, yellow when some need runs, red when tests are lost only because updates ship together. */
export const counts = (kept: number, total: number, bad = false) => (
  <Lozenge appearance={kept === total ? 'success' : bad ? 'removed' : 'moved'}>{`${kept} of ${total} still count`}</Lozenge>
);

export function Together({ a }: { a: PlannedApproval }) {
  if (a.updateIds.length === 0) return <Text>Not assessed yet</Text>;
  return a.kept === null || a.total === null ? <Lozenge appearance="removed">No answer</Lozenge> : counts(a.kept, a.total, a.lost > 0);
}

/** Days on the track, and the last day on which they can start. */
export function Track({ track }: { track: PlannedApproval['track'] }) {
  if (!track) return <Text>—</Text>;
  if (track.days === 0) return <Text>None</Text>;
  return (
    <Stack space="space.050">
      <Line>
        {track.days} {track.days === 1 ? 'day' : 'days'}
      </Line>
      {track.startBy && (track.late ? <Lozenge appearance="removed">{`Too late: last start ${track.startBy}`}</Lozenge> : <Line>Start by {track.startBy}</Line>)}
    </Stack>
  );
}

/** What Jira knows and nobody told Warrant: change requests never assessed, and releases decided as one car would get them. */
export function JiraWork({ spaceId, onLook }: { spaceId: string | null; onLook: (updateIds: string[]) => void }) {
  const [work, setWork] = useState<Work | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api
      .getJiraWork(spaceId)
      .then((r) => {
        if (!current) return;
        if (failed(r)) setError(r.error);
        else setWork(r);
      })
      .catch((e: unknown) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [spaceId]);

  if (error) {
    return (
      <SectionMessage appearance="warning" title="The work items in Jira could not be read">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!work) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Reading the work items in Jira" />
        <Text>Looking through Jira for changes and releases…</Text>
      </Inline>
    );
  }
  return (
    <Stack space="space.300">
      <Requests requests={work.requests} />
      <Releases work={work} onLook={onLook} />
      {work.more && <Text>There are more work items in Jira than fit on this page. The newest were read.</Text>}
    </Stack>
  );
}

function Requests({ requests }: { requests: ChangeRequest[] }) {
  // With several vehicles, every answer says which one it is for.
  const several = new Set(requests.flatMap((r) => r.answer?.approvalName ?? [])).size > 1;
  return (
    <Stack space="space.150">
      <Stack space="space.050">
        <Heading size="medium">{requests.length > 0 ? `Change requests nobody has assessed (${requests.length})` : 'Change requests nobody has assessed'}</Heading>
        <Text>
          {requests.length > 0
            ? 'Work items that are open or planned for a release, and name a value or component of an approval. The answer is for each change alone. To track one, open it and choose Assess braking tests in its ••• menu.'
            : 'None. No work item names a braking value that Warrant does not know.'}
        </Text>
      </Stack>
      {requests.length > 0 && (
        <DynamicTable
          label="Change requests nobody has assessed"
          rowsPerPage={10}
          head={{
            cells: [
              { key: 'issue', content: 'Work item' },
              { key: 'names', content: 'What it changes' },
              ...(several ? [{ key: 'approval', content: 'Approval' }] : []),
              { key: 'release', content: 'Release' },
              { key: 'kept', content: 'Alone' },
              { key: 'runs', content: 'New runs' },
            ],
          }}
          rows={requests.map((r) => ({
            key: r.issueKey,
            cells: [
              {
                key: 'issue',
                content: (
                  <Text>
                    <Link href={`/browse/${r.issueKey}`}>{r.issueKey}</Link> {r.summary}
                  </Text>
                ),
              },
              { key: 'names', content: r.names.join('; ') },
              ...(several ? [{ key: 'approval', content: r.answer?.approvalName ?? '—' }] : []),
              { key: 'release', content: r.releases.join(', ') || '—' },
              { key: 'kept', content: r.answer ? counts(r.answer.kept, r.answer.total) : <Lozenge appearance="moved">Value needed</Lozenge> },
              { key: 'runs', content: r.answer ? String(r.answer.runsNeeded) : '—' },
            ],
          }))}
        />
      )}
    </Stack>
  );
}

function Releases({ work: { releases }, onLook }: { work: Work; onLook: (updateIds: string[]) => void }) {
  const rows = releases.flatMap((r) => r.approvals.map((a) => ({ release: r, a })));
  const waiting = releases.filter((r) => r.notAssessed.some((n) => !n.answer));
  return (
    <Stack space="space.150">
      <Stack space="space.050">
        <Heading size="medium">Releases planned in Jira</Heading>
        <Text>
          {releases.length > 0
            ? 'From the fix versions of your work items. All updates of a release go into the same car, so they are decided together.'
            : 'None yet. Give updates a fix version in Jira, and Warrant decides everything in that release as one car would get it.'}
        </Text>
      </Stack>
      {rows.length > 0 && (
        <DynamicTable
          label="Releases planned in Jira"
          head={{
            cells: [
              { key: 'release', content: 'Release' },
              { key: 'updates', content: 'Updates in it' },
              { key: 'kept', content: 'Together' },
              { key: 'runs', content: 'New runs' },
              { key: 'track', content: 'On the track' },
              { key: 'note', content: 'What to know' },
              { key: 'look', content: '' },
            ],
          }}
          rows={rows.flatMap(({ release, a }) => {
            const w = a.withRequests;
            const all = w && `With ${w.issueKeys.join(', ')} in it`;
            return [
              {
                key: `${release.id} ${a.approvalId}`,
                cells: [
                  {
                    key: 'release',
                    content: (
                      <Stack>
                        <Line strong>{release.name}</Line>
                        <Line>{release.date ?? 'No date'}</Line>
                      </Stack>
                    ),
                  },
                  {
                    key: 'updates',
                    content: (
                      <Stack>
                        <Text>{a.updateIds.join(', ') || 'None yet'}</Text>
                        {release.approvals.length > 1 && <Text>{a.approvalName}</Text>}
                      </Stack>
                    ),
                  },
                  { key: 'kept', content: <Together a={a} /> },
                  { key: 'runs', content: a.runsNeeded === null ? '—' : String(a.runsNeeded) },
                  { key: 'track', content: <Track track={a.track} /> },
                  { key: 'note', content: a.kept === null ? a.conflicts.join('; ') : a.lost > 0 ? `${a.lost} ${a.lost === 1 ? 'test counts' : 'tests count'} only while the updates ship apart` : '' },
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
              },
              // The same car once the requests nobody has assessed are in it: a line of its own, because it is often the one that matters.
              ...(w
                ? [
                    {
                      key: `${release.id} ${a.approvalId} all`,
                      cells: [
                        { key: 'release', content: '' },
                        { key: 'updates', content: <Text weight="medium">{all}</Text> },
                        { key: 'kept', content: w.kept === null || w.total === null ? <Lozenge appearance="removed">No answer</Lozenge> : counts(w.kept, w.total, a.kept !== null && w.kept < a.kept) },
                        { key: 'runs', content: w.runsNeeded === null ? '—' : <Text weight="medium">{String(w.runsNeeded)}</Text> },
                        { key: 'track', content: <Track track={w.track} /> },
                        {
                          key: 'note',
                          content: w.kept === null ? `They contradict each other. ${w.conflicts.join('; ')}` : a.runsNeeded !== null && w.runsNeeded !== null && w.runsNeeded > a.runsNeeded ? `${runs(w.runsNeeded)} instead of ${a.runsNeeded}` : 'Nobody has assessed it yet',
                        },
                        { key: 'look', content: '' },
                      ],
                    },
                  ]
                : []),
            ];
          })}
        />
      )}
      {waiting.length > 0 && (
        <SectionMessage appearance="warning" title="Some change requests in these releases cannot be decided yet">
          {waiting.map((r) => (
            <Text key={r.id}>
              {r.name}: {r.notAssessed.filter((n) => !n.answer).map((n) => n.issueKey).join(', ')}. The new value is not clear from the text, so no number above includes it.
            </Text>
          ))}
        </SectionMessage>
      )}
    </Stack>
  );
}
