import React, { useEffect, useState } from 'react';
import { DynamicTable, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { JiraWork } from '../updates/jira-work';
import type { Overview } from '../updates/overview';
import { api, failed, message } from './api';
import { counts, Together, Track } from './JiraWork';
import { Line } from './Line';
import { AssessmentState } from './Overview';

/** A date or a work item key that stays on one line. */
const unbroken = (text: string) => text.replaceAll('-', '\u2011');

type Read<T> = { value: T } | { error: string } | null;

/** Asks once. Null while the answer is on its way. */
function useAnswer<T extends object>(ask: () => Promise<T | { error: string }>): Read<T> {
  const [read, setRead] = useState<Read<T>>(null);
  useEffect(() => {
    let current = true;
    ask()
      .then((r) => current && setRead(failed(r) ? { error: r.error } : { value: r as T }))
      .catch((e: unknown) => current && setRead({ error: message(e) }));
    return () => {
      current = false;
    };
    // The dashboard draws the widget anew to refresh it.
  }, []);
  return read;
}

function Answer<T>({ read, waiting, children }: { read: Read<T>; waiting: string; children: (value: T) => React.ReactNode }) {
  if (!read) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label={waiting} />
        <Text>{waiting}…</Text>
      </Inline>
    );
  }
  if ('error' in read) {
    return (
      <SectionMessage appearance="error" title="Warrant could not read this">
        <Text>{read.error}</Text>
      </SectionMessage>
    );
  }
  return <>{children(read.value)}</>;
}

/** For a Jira dashboard, classic or new, often in a column of 450 pixels: the planned releases first, because that is where evidence gets lost, then every update. */
export function Dashboard() {
  const work = useAnswer<JiraWork>(() => api.getJiraWork(null));
  const updates = useAnswer<Overview>(() => api.getOverview());
  if (updates && 'value' in updates && updates.value.rows.length === 0) {
    return <Text>No software update to show yet. Open Apps, then Warrant, and load the sample or assess a change.</Text>;
  }
  return (
    <Stack space="space.300">
      <Answer read={work} waiting="Deciding the planned releases">
        {(w) => <Planned work={w} />}
      </Answer>
      <Answer read={updates} waiting="Deciding every update">
        {(o) => <Updates overview={o} />}
      </Answer>
    </Stack>
  );
}

function Planned({ work: { releases, requests } }: { work: JiraWork }) {
  const unclear = releases.flatMap((r) => r.notAssessed.filter((n) => !n.answer).map((n) => `${n.issueKey} in ${r.name}`));
  return (
    <Stack space="space.150">
      <Heading size="small">Releases planned in Jira</Heading>
      {releases.length === 0 && <Text>None yet. Give the updates a fix version in Jira.</Text>}
      {releases.length > 0 && (
        <DynamicTable
          label="Releases planned in Jira"
          head={{
            cells: [
              { key: 'release', content: 'Release', width: 22 },
              { key: 'updates', content: 'In it', width: 15 },
              { key: 'kept', content: 'In one car', width: 26 },
              { key: 'runs', content: 'Runs', width: 13 },
              { key: 'track', content: 'On the track', width: 24 },
            ],
          }}
          rows={releases.flatMap((release) =>
            release.approvals.flatMap((a) => {
              const w = a.withRequests;
              const key = `${release.id} ${a.approvalId}`;
              return [
                {
                  key,
                  cells: [
                    {
                      key: 'release',
                      content: (
                        <Stack>
                          <Line strong>{release.name}</Line>
                          <Line>{release.date ? unbroken(release.date) : 'No date'}</Line>
                        </Stack>
                      ),
                    },
                    { key: 'updates', content: a.updateIds.join(', ') || 'None yet' },
                    { key: 'kept', content: <Together a={a} /> },
                    { key: 'runs', content: a.runsNeeded === null ? '—' : String(a.runsNeeded) },
                    { key: 'track', content: <Track track={a.track} /> },
                  ],
                },
                ...(w
                  ? [
                      {
                        key: `${key} all`,
                        cells: [
                          { key: 'release', content: '' },
                          { key: 'updates', content: <Text weight="medium">With {w.issueKeys.join(', ')}</Text> },
                          { key: 'kept', content: w.kept === null || w.total === null ? <Lozenge appearance="removed">No answer</Lozenge> : counts(w.kept, w.total, a.kept !== null && w.kept < a.kept) },
                          { key: 'runs', content: w.runsNeeded === null ? '—' : <Text weight="medium">{String(w.runsNeeded)}</Text> },
                          { key: 'track', content: <Track track={w.track} /> },
                        ],
                      },
                    ]
                  : []),
              ];
            }),
          )}
        />
      )}
      {unclear.length > 0 && <Text>Not in these numbers, because the new value is not clear from the text: {unclear.join('; ')}.</Text>}
      {requests.length > 0 && (
        <Text>
          Nobody has assessed{' '}
          {requests.map((r, i) => (
            <React.Fragment key={r.issueKey}>
              {i > 0 && ', '}
              <Link href={`/browse/${r.issueKey}`}>{unbroken(r.issueKey)}</Link>
            </React.Fragment>
          ))}
          .
        </Text>
      )}
    </Stack>
  );
}

function Updates({ overview: { rows, total } }: { overview: Overview }) {
  return (
    <Stack space="space.150">
      <Heading size="small">Software updates</Heading>
      <DynamicTable
        label="Software updates"
        rowsPerPage={8}
        head={{
          cells: [
            { key: 'update', content: 'Update', width: 37 },
            { key: 'kept', content: 'Alone', width: 26 },
            { key: 'runs', content: 'Runs', width: 13 },
            { key: 'assessment', content: 'Assessment', width: 24 },
          ],
        }}
        rows={rows.map((r) => ({
          key: r.updateId,
          cells: [
            {
              key: 'update',
              content: (
                <Stack>
                  <Line strong>
                    {r.updateId} · {r.summary}
                  </Line>
                  <Line>
                    <Link href={`/browse/${r.issueKey}`}>{r.issueKey}</Link>
                  </Line>
                </Stack>
              ),
            },
            {
              key: 'kept',
              content: (
                <Stack space="space.050" alignInline="start">
                  {counts(r.kept, r.total)}
                  {r.onHold > 0 && <Lozenge appearance="removed">{`${r.onHold} on hold`}</Lozenge>}
                </Stack>
              ),
            },
            { key: 'runs', content: String(r.runsNeeded) },
            { key: 'assessment', content: <AssessmentState assessment={r.assessment} /> },
          ],
        }))}
      />
      {total > rows.length && (
        <Text>
          The newest {rows.length} of {total} updates.
        </Text>
      )}
    </Stack>
  );
}
