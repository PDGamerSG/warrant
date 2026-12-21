import React, { useEffect, useState } from 'react';
import { Button, DynamicTable, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { ChangeRequest, JiraWork as Work, PlannedApproval } from '../updates/jira-work';
import { api, failed, message } from './api';

const counts = (kept: number, total: number, bad = false) => (
  <Lozenge appearance={kept === total ? 'success' : bad ? 'removed' : 'inprogress'}>{`${kept} of ${total} still count`}</Lozenge>
);

const together = (a: PlannedApproval) => (a.kept === null || a.total === null ? <Lozenge appearance="removed">No answer</Lozenge> : counts(a.kept, a.total, a.lost > 0));

/** Days on the track, and the last day on which they can start. */
function Track({ track }: { track: PlannedApproval['track'] }) {
  if (!track) return <Text>—</Text>;
  if (track.days === 0) return <Text>None</Text>;
  return (
    <Stack space="space.050">
      <Text>
        {track.days} {track.days === 1 ? 'day' : 'days'}
      </Text>
      {track.startBy && (track.late ? <Lozenge appearance="removed">{`Too late: last start ${track.startBy}`}</Lozenge> : <Text>Start by {track.startBy}</Text>)}
    </Stack>
  );
}

/** What a release comes to with the changes nobody has assessed in the same car. */
function inTheCarToo(w: NonNullable<PlannedApproval['withRequests']>, a: PlannedApproval, several: boolean): string {
  const start = `${several ? `${a.approvalName}: ` : ''}With ${w.issueKeys.join(', ')} in the same car`;
  if (w.kept === null) return `${start}, there is no answer. They contradict each other. ${w.conflicts.join('; ')}.`;
  const left = w.kept === 0 ? `none of the ${w.total} tests still counts` : `${w.kept} of ${w.total} tests still count`;
  const { track } = w;
  const days = track && track.days > 0 ? ` That is ${track.days} ${track.days === 1 ? 'day' : 'days'} on the track${track.startBy ? (track.late ? `, and ${track.startBy}, the last day to start, has passed` : `, so driving has to start by ${track.startBy}`) : ''}.` : '';
  return `${start}, ${left}: ${w.runsNeeded} new runs${a.runsNeeded === null ? '' : ` instead of ${a.runsNeeded}`}.${days}`;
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
            ? 'Open work items that name a value or component of an approval. The answer is for each change alone. To track one, open it and choose Assess braking tests in its ••• menu.'
            : 'None. No open work item names a braking value that Warrant does not know.'}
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
  const waiting = releases.filter((r) => r.notAssessed.length > 0);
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
              { key: 'lost', content: 'Lost only together' },
              { key: 'look', content: '' },
            ],
          }}
          rows={rows.map(({ release, a }) => ({
            key: `${release.id} ${a.approvalId}`,
            cells: [
              {
                key: 'release',
                content: (
                  <Stack>
                    <Text weight="medium">{release.name}</Text>
                    <Text>{release.date ?? 'No date'}</Text>
                  </Stack>
                ),
              },
              {
                key: 'updates',
                content: (
                  <Stack>
                    <Text>{a.updateIds.join(', ')}</Text>
                    {release.approvals.length > 1 && <Text>{a.approvalName}</Text>}
                  </Stack>
                ),
              },
              { key: 'kept', content: together(a) },
              { key: 'runs', content: a.runsNeeded === null ? '—' : String(a.runsNeeded) },
              { key: 'track', content: <Track track={a.track} /> },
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
          }))}
        />
      )}
      {waiting.length > 0 && (
        <SectionMessage appearance="warning" title="These numbers leave out change requests nobody has assessed">
          {waiting.map((r) => (
            <Stack key={r.id}>
              <Text>
                {r.name} leaves out {r.notAssessed.map((n) => n.issueKey).join(', ')}.
              </Text>
              {r.approvals.map((a) => a.withRequests && <Text key={a.approvalId}>{inTheCarToo(a.withRequests, a, r.approvals.length > 1)}</Text>)}
            </Stack>
          ))}
        </SectionMessage>
      )}
    </Stack>
  );
}
