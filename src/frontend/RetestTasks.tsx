import React, { useEffect, useState } from 'react';
import { Button, CheckboxGroup, Heading, Inline, SectionMessage, Stack, Text } from '@forge/react';
import type { TaskOutcome } from '../tasks/confirm';
import { api, message, type UpdateReview } from './api';
import { TestDay } from './TestDay';
import { Ways } from './Ways';

const OUTCOME_TEXT: Record<TaskOutcome['outcome'], string> = {
  created: 'created',
  retargeted: 'given the new target',
  reopened: 'reopened',
  unchanged: 'already up to date',
  'no-longer-needed': 'marked no longer needed',
  'pending-resolution': 'waiting for Jira to confirm',
  failed: 'failed',
};

export function RetestTasks({
  review,
  trying,
  updateId,
  onDone,
}: {
  review: UpdateReview;
  /** A value on the slider that is not saved, such as "0.9 s", or null. */
  trying: string | null;
  updateId: string;
  onDone: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<string[]>(review.taskable);
  const [busy, setBusy] = useState(false);
  const [outcomes, setOutcomes] = useState<TaskOutcome[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const taskableKey = review.taskable.join(',');
  useEffect(() => setSelected(review.taskable), [review.revision, taskableKey]);
  useEffect(() => setOutcomes(null), [review.revision]);

  const labelFor = (caseId: string) => review.view.rows.find((r) => r.caseId === caseId)?.caseLabel ?? caseId;

  const confirm = async () => {
    if (review.revision === undefined) return;
    setBusy(true);
    setError(null);
    setOutcomes(null);
    try {
      const result = await api.confirmTasks(updateId, review.revision, selected);
      if (result.ok) setOutcomes(result.outcomes);
      else setError(result.error);
      await onDone();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const fresh = selected.filter((id) => !review.tasks[id]).length;
  const reused = selected.length - fresh;
  const buttonText = [
    fresh > 0 ? `Create ${fresh} ${fresh === 1 ? 'task' : 'tasks'}` : null,
    reused > 0 ? `${fresh > 0 ? 'update' : 'Update'} ${reused} ${reused === 1 ? 'task' : 'tasks'}` : null,
  ]
    .filter(Boolean)
    .join(' and ') || 'Create tasks';

  const counts = (outcomes ?? []).reduce<Record<string, number>>(
    (acc, o) => ({ ...acc, [o.outcome]: (acc[o.outcome] ?? 0) + 1 }),
    {},
  );
  const failures = (outcomes ?? []).filter((o): o is Extract<TaskOutcome, { outcome: 'failed' }> => o.outcome === 'failed');

  return (
    <Stack space="space.150">
      <Heading size="small">Re-test tasks in Jira</Heading>
      {trying && (
        <SectionMessage appearance="warning" title={`These are the tests of saved revision ${review.revision}, not of ${trying}`}>
          <Text>To create tasks for {trying}, save it as a revision first.</Text>
        </SectionMessage>
      )}
      <Text>
        One task per open test, beside the update in Jira. A test that already has a task keeps it and gets the new target.
        Closing a task does not settle its test; only a result does.
      </Text>
      {review.taskable.length === 0 ? (
        <Text>No test needs a re-test in this revision.</Text>
      ) : (
        <CheckboxGroup
          name="warrant-task-cases"
          options={review.taskable.map((id) => ({ label: review.tasks[id] ? `${labelFor(id)} (has ${review.tasks[id]!.issueKey})` : labelFor(id), value: id }))}
          value={selected}
          onChange={(values: string[]) => setSelected(values)}
        />
      )}
      {review.taskable.length > 0 && <Inline space="space.100" alignBlock="center">
        <Button appearance="primary" onClick={() => void confirm()} isDisabled={busy || selected.length === 0}>
          {busy ? 'Working…' : buttonText}
        </Button>
      </Inline>}
      {error && (
        <SectionMessage appearance="error" title="Some tasks may not have been created">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {outcomes && (
        <SectionMessage appearance={failures.length > 0 || counts['pending-resolution'] ? 'warning' : 'success'} title={counts['pending-resolution'] ? 'Jira has not confirmed every task yet' : failures.length > 0 ? 'Some tasks were not created' : 'Done'}>
          <Text>
            {Object.entries(counts)
              .map(([k, n]) => `${n} ${OUTCOME_TEXT[k as TaskOutcome['outcome']]}`)
              .join(' · ')}
          </Text>
          {failures.map((f) => (
            <Text key={f.caseId}>
              {labelFor(f.caseId)}: {f.error}
            </Text>
          ))}
        </SectionMessage>
      )}
      <Ways ways={review.ways} runs={review.newRunsNeeded} />
      <TestDay review={review} updateId={updateId} onChanged={onDone} />
    </Stack>
  );
}
