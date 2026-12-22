import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Inline,
  Link,
  List,
  ListItem,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  useProductContext,
} from '@forge/react';
import { router } from '@forge/bridge';
import type { RequestSummary } from '../updates/request-panel';
import type { IssueSummary } from '../view/issue-summary';
import { api, failed, message } from './api';
import { AskRovo } from './AskRovo';
import { STATE_APPEARANCE } from './appearance';
import { Line } from './Line';

function OpenWarrant({ updateId }: { updateId: string }) {
  const context = useProductContext();
  const project = (context?.extension as { project?: { key?: string } } | undefined)?.project?.key;
  if (!project) return null;
  return (
    <Button
      onClick={() =>
        void router.navigate({
          target: 'module',
          moduleKey: 'warrant-project-page',
          projectKey: project,
          path: `?update=${updateId}`,
        })
      }
    >
      Open in Warrant
    </Button>
  );
}

const Together = ({ lines }: { lines: string[] }) =>
  lines.length === 0 ? null : (
    <SectionMessage appearance="warning">
      {lines.map((t) => (
        <Text key={t}>{t}</Text>
      ))}
    </SectionMessage>
  );

function UpdateSummaryView({ s, together }: { s: Extract<IssueSummary, { kind: 'update' }>; together: string[] }) {
  return (
    <Stack space="space.100">
      <Text>
        <Strong>{s.headline}</Strong>
      </Text>
      <Together lines={together} />
      {s.open.length > 0 && (
        <List type="unordered">
          {s.open.map((c) => (
            <ListItem key={c.caseId}>
              {c.caseLabel}: {c.stateLabel.toLowerCase()}
            </ListItem>
          ))}
        </List>
      )}
      <Text>
        {s.updateId}, revision {s.revision}. Assessment: {s.assessment}
      </Text>
      <Inline space="space.100" shouldWrap>
        <OpenWarrant updateId={s.updateId} />
        <AskRovo prompt={`Which braking tests still need runs for ${s.updateId}, and why?`}>Ask the Warrant agent</AskRovo>
      </Inline>
    </Stack>
  );
}

function TaskSummaryView({ s }: { s: Extract<IssueSummary, { kind: 'task' }> }) {
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Strong>{s.caseLabel}</Strong>
        <Lozenge appearance={STATE_APPEARANCE[s.state]} maxWidth={300}>
          {s.stateLabel}
        </Lozenge>
      </Inline>
      <Text>{s.why}</Text>
      <Text>
        For {s.updateId} (<Link href={`/browse/${s.updateIssueKey}`}>{s.updateIssueKey}</Link>), revision {s.revision}. Build to
        test: {s.build}.
      </Text>
      {s.targetRevision !== s.revision && (
        <SectionMessage appearance="warning" title="The update moved on">
          <Text>
            This task targets revision {s.targetRevision}. Confirm the tasks again in Warrant to point it at revision{' '}
            {s.revision}.
          </Text>
        </SectionMessage>
      )}
      <Text>
        {s.stillNeeded
          ? 'Closing this task does not settle the test. Add the result in Warrant.'
          : 'The current revision no longer needs this run.'}
      </Text>
      <OpenWarrant updateId={s.updateId} />
    </Stack>
  );
}

function ApprovalSummaryView({ s }: { s: Extract<IssueSummary, { kind: 'approval' }> }) {
  return (
    <Stack space="space.100">
      <Text>
        <Strong>
          {s.approvalId} · {s.name}
        </Strong>
      </Text>
      <Text>
        {s.cases} tests, {s.runs} runs.{' '}
        {s.updates.length === 0 ? 'No update is assessed against it yet.' : `Updates assessed against it: ${s.updates.join(', ')}.`}
      </Text>
      <Text>Who can open this work item can see the approval in Warrant. Who can edit it can change its assumptions.</Text>
    </Stack>
  );
}

const TO_TRACK = 'Nothing is saved. To see more or to track this change, choose Assess braking tests in the ••• menu.';

function RequestSummaryView({ s }: { s: Extract<RequestSummary, { kind: 'request' }> }) {
  const context = useProductContext();
  const key = (context?.extension as { issue?: { key?: string } } | undefined)?.issue?.key;
  return (
    <Stack space="space.100">
      {s.answers.map((a) => (
        <Stack key={a.approvalName} space="space.050">
          <Text>
            <Strong>{a.headline}</Strong>
          </Text>
          <Together lines={a.together} />
          <Line>
            {a.approvalName}.{a.rests ? ` ${a.rests}` : ''}
          </Line>
        </Stack>
      ))}
      <Line>
        {s.changes.join('; ')}. Read from “{s.readFrom.join('” and “')}”.
      </Line>
      {s.warnings.map((w) => (
        <Line key={w}>{w}</Line>
      ))}
      <Line>{TO_TRACK}</Line>
      {key && <AskRovo prompt={`Which braking tests does the change in ${key} affect, and which update can it not ship with?`}>Ask the Warrant agent</AskRovo>}
    </Stack>
  );
}

function QuestionView({ s }: { s: Extract<RequestSummary, { kind: 'question' }> }) {
  return (
    <Stack space="space.100">
      <Text>
        <Strong>Which value is meant?</Strong>
      </Text>
      {s.asks.map((a) => (
        <Text key={`${a.label} ${a.why}`}>
          {a.label}: {a.why} “{a.quote}”
        </Text>
      ))}
      <Text>Write the new value into this work item, or enter it with Assess braking tests in the ••• menu.</Text>
    </Stack>
  );
}

function App() {
  const [summary, setSummary] = useState<IssueSummary | RequestSummary | null | undefined>(undefined);
  const [together, setTogether] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getIssueSummary()
      .then((r) => {
        if (failed(r)) return setError(r.error);
        setTogether(r.together ?? []);
        setSummary(r.summary);
      })
      .catch((e: unknown) => setError(message(e)));
  }, []);

  if (error) return <Text>{error}</Text>;
  if (summary === undefined) return <Spinner size="small" label="Reading the evidence" />;
  if (summary === null) return <Text>This work item names no braking value or component of an approval. If it changes braking software, write what changes, such as the old and the new value.</Text>;
  if (summary.kind === 'no-approval')
    return <Text>No approval is set up in Warrant yet, so there is nothing to compare this work item with. Open Warrant in the Apps menu to load the sample or set up an approval.</Text>;
  if (summary.kind === 'already') return <Text>{summary.says.join(' ')} So this work item changes nothing, and every test counts as before.</Text>;
  if (summary.kind === 'removed') return <Text>Warrant wrote this work item for an update or an approval that it no longer holds, for example because the sample was started over.</Text>;
  if (summary.kind === 'request') return <RequestSummaryView s={summary} />;
  if (summary.kind === 'question') return <QuestionView s={summary} />;
  if (summary.kind === 'approval') return <ApprovalSummaryView s={summary} />;
  return summary.kind === 'update' ? <UpdateSummaryView s={summary} together={together} /> : <TaskSummaryView s={summary} />;
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
