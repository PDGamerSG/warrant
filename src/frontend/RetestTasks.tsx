import React, { useEffect, useState } from 'react';
import { Button, CheckboxGroup, Heading, Inline, SectionMessage, Stack, Text } from '@forge/react';
import type { TaskOutcome } from '../tasks/confirm';
import { api, message, type UpdateReview } from './api';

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
  updateId,
  onDone,
}: {
  review: UpdateReview;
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

  const counts = (outcomes ?? []).reduce<Record<string, number>>(
    (acc, o) => ({ ...acc, [o.outcome]: (acc[o.outcome] ?? 0) + 1 }),
    {},
  );
  const failures = (outcomes ?? []).filter((o): o is Extract<TaskOutcome, { outcome: 'failed' }> => o.outcome === 'failed');

  return (
    <Stack space="space.100">
      <Heading size="small">Re-test tasks</Heading>
      <Text>
        Choose which cases get a re-test task. A task already open for a case is reused and gets the new target; a task
        the revision no longer needs is marked, never deleted.
      </Text>
      {review.taskable.length === 0 ? (
        <Text>No case needs evidence in this revision.</Text>
      ) : (
        <CheckboxGroup
          name="warrant-task-cases"
          options={review.taskable.map((id) => ({ label: labelFor(id), value: id }))}
          value={selected}
          onChange={(values: string[]) => setSelected(values)}
        />
      )}
      <Inline space="space.100" alignBlock="center">
        <Button appearance="primary" onClick={() => void confirm()} isDisabled={busy || selected.length === 0}>
          {busy ? 'Working…' : `Confirm ${selected.length} re-test task${selected.length === 1 ? '' : 's'}`}
        </Button>
      </Inline>
      {error && (
        <SectionMessage appearance="error" title="Tasks were not changed">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {outcomes && (
        <SectionMessage appearance={failures.length > 0 ? 'warning' : 'success'} title="Re-test tasks confirmed">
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
    </Stack>
  );
}
