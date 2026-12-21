import React from 'react';
import { Button, DynamicTable, Link, Lozenge, Stack, Text } from '@forge/react';
import type { MapRange } from '../view/map-view';
import type { UpdateViewRow } from '../view/update-view';
import type { TaskCell, UpdateReview } from './api';
import { STATE_APPEARANCE } from './appearance';

function evidenceText(row: UpdateViewRow): string {
  const refs = row.cited.map((c) => c.ref).join(', ');
  if (row.assumption) return `${refs} · ${row.assumption.id} (${row.assumption.parameter} ${row.assumption.range})`;
  return refs || '—';
}

function TaskLink({ task, revision }: { task: TaskCell | undefined; revision: number | undefined }) {
  if (!task) return <Text>—</Text>;
  const notes = [
    task.state === 'no-longer-needed' ? 'no longer needed' : task.status,
    task.state === 'open' && revision !== undefined && task.targetRevision !== revision
      ? `targets revision ${task.targetRevision}`
      : null,
  ].filter(Boolean);
  return (
    <Text>
      <Link href={`/browse/${task.issueKey}`}>{task.issueKey}</Link>
      {notes.length > 0 ? ` · ${notes.join(', ')}` : ''}
    </Text>
  );
}

const state = (row: { state: UpdateViewRow['state']; stateLabel: string }) => (
  <Lozenge appearance={STATE_APPEARANCE[row.state]} maxWidth={300}>
    {row.stateLabel}
  </Lozenge>
);

/** Every case of the saved revision. */
export function CaseTable({ review, onOpen }: { review: UpdateReview; onOpen: (caseId: string) => void }) {
  const head = {
    cells: [
      { key: 'case', content: 'Test' },
      { key: 'state', content: 'State' },
      { key: 'why', content: 'Why' },
      { key: 'evidence', content: 'Evidence' },
      ...(review.stored ? [{ key: 'task', content: 'Re-test task' }] : []),
      { key: 'open', content: '' },
    ],
  };
  const rows = review.view.rows.map((row) => ({
    key: row.caseId,
    cells: [
      { key: 'case', content: row.caseLabel },
      { key: 'state', content: state(row) },
      {
        key: 'why',
        content: (
          <Stack>
            <Text>{row.why}</Text>
            {row.nextAction && <Text weight="medium">{row.nextAction}</Text>}
          </Stack>
        ),
      },
      { key: 'evidence', content: evidenceText(row) },
      ...(review.stored
        ? [{ key: 'task', content: <TaskLink task={review.tasks[row.caseId]} revision={review.revision} /> }]
        : []),
      {
        key: 'open',
        content: (
          <Button aria-label={`Details of ${row.caseLabel}`} onClick={() => onOpen(row.caseId)}>
            Details
          </Button>
        ),
      },
    ],
  }));
  return <DynamicTable label="Tests" head={head} rows={rows} />;
}

/** Every case at a value that is not saved, beside their saved state. */
export function PreviewTable({ review, at }: { review: UpdateReview; at: MapRange }) {
  const head = {
    cells: [
      { key: 'case', content: 'Test' },
      { key: 'now', content: 'Saved revision' },
      { key: 'then', content: 'At this value' },
      { key: 'why', content: 'Why' },
    ],
  };
  const rows = review.view.rows.map((row) => {
    const then = at.cases[row.caseId];
    return {
      key: row.caseId,
      cells: [
        { key: 'case', content: row.caseLabel },
        { key: 'now', content: state(row) },
        { key: 'then', content: then ? state(then) : '—' },
        { key: 'why', content: then?.why ?? '—' },
      ],
    };
  });
  return <DynamicTable label="Tests" head={head} rows={rows} />;
}
