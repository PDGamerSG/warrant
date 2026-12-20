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
import type { IssueSummary } from '../view/issue-summary';
import { api, failed, message } from './api';
import { STATE_APPEARANCE } from './appearance';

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

function UpdateSummaryView({ s }: { s: Extract<IssueSummary, { kind: 'update' }> }) {
  return (
    <Stack space="space.100">
      <Text>
        <Strong>{s.headline}</Strong>
      </Text>
      <Text>
        Revision {s.revision} · {s.supported} of {s.total} tests still count · {s.newRunsNeeded} new runs needed
      </Text>
      {s.open.length > 0 && (
        <List type="unordered">
          {s.open.map((c) => (
            <ListItem key={c.caseId}>
              {c.caseLabel}: {c.stateLabel.toLowerCase()}
            </ListItem>
          ))}
        </List>
      )}
      <Text>Assessment: {s.assessment}</Text>
      <OpenWarrant updateId={s.updateId} />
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

function App() {
  const [summary, setSummary] = useState<IssueSummary | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getIssueSummary()
      .then((r) => (failed(r) ? setError(r.error) : setSummary(r.summary)))
      .catch((e: unknown) => setError(message(e)));
  }, []);

  if (error) return <Text>{error}</Text>;
  if (summary === undefined) return <Spinner size="small" label="Reading the evidence" />;
  if (summary === null) return <Text>Warrant has no record of this issue.</Text>;
  if (summary.kind === 'approval') return <ApprovalSummaryView s={summary} />;
  return summary.kind === 'update' ? <UpdateSummaryView s={summary} /> : <TaskSummaryView s={summary} />;
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
