import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  CheckboxGroup,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  ModalTransition,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Text,
  Textfield,
} from '@forge/react';
import { api, failed, type TaskCell, type UpdateReview, type UpdateSummary } from './api';
import { STATE_APPEARANCE } from './appearance';
import { EvidenceDrawer } from './EvidenceDrawer';
import { PasteResult } from './PasteResult';
import type { TaskOutcome } from '../tasks/confirm';
import type { UpdateViewRow } from '../view/update-view';


const OUTCOME_TEXT: Record<TaskOutcome['outcome'], string> = {
  created: 'created',
  retargeted: 'given the new target',
  reopened: 'reopened',
  unchanged: 'already up to date',
  'no-longer-needed': 'marked no longer needed',
  'pending-resolution': 'waiting for Jira to confirm',
  failed: 'failed',
};

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

function evidenceText(row: UpdateViewRow): string {
  const refs = row.cited.map((c) => c.ref).join(', ');
  if (row.assumption) return `${refs} · ${row.assumption.id} (${row.assumption.parameter} ${row.assumption.range})`;
  return refs || '—';
}

function TaskLink({ task, revision }: { task: TaskCell | undefined; revision: number | undefined }) {
  if (!task) return <Text>—</Text>;
  const notes = [
    task.state === 'no-longer-needed' ? 'no longer needed' : null,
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

function CaseTable({ review, onOpen }: { review: UpdateReview; onOpen: (caseId: string) => void }) {
  const head = {
    cells: [
      { key: 'case', content: 'Case' },
      { key: 'state', content: 'State' },
      { key: 'why', content: 'Why' },
      { key: 'next', content: 'Next' },
      { key: 'evidence', content: 'Evidence' },
      ...(review.stored ? [{ key: 'task', content: 'Re-test task' }] : []),
      { key: 'open', content: '' },
    ],
  };
  const rows = review.view.rows.map((row) => ({
    key: row.caseId,
    cells: [
      { key: 'case', content: row.caseLabel },
      { key: 'state', content: <Lozenge appearance={STATE_APPEARANCE[row.state]} maxWidth={300}>{row.stateLabel}</Lozenge> },
      { key: 'why', content: row.why },
      { key: 'next', content: row.nextAction ?? '—' },
      { key: 'evidence', content: evidenceText(row) },
      ...(review.stored
        ? [{ key: 'task', content: <TaskLink task={review.tasks[row.caseId]} revision={review.revision} /> }]
        : []),
      {
        key: 'open',
        content: (
          <Button appearance="subtle" onClick={() => onOpen(row.caseId)}>
            Details
          </Button>
        ),
      },
    ],
  }));
  return <DynamicTable head={head} rows={rows} />;
}

function ConfirmTasks({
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

export function UpdatePanel({ updates, onChanged }: { updates: UpdateSummary[]; onChanged: () => void }) {
  const [selected, setSelected] = useState('U-102');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [review, setReview] = useState<UpdateReview | null>(null);
  const [draftShown, setDraftShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openCase, setOpenCase] = useState<string | null>(null);

  const fetchReview = useCallback(async (updateId: string, edits: Record<string, string>) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.getUpdateReview(updateId, edits);
      if (failed(result)) setError(result.error);
      else {
        setReview(result);
        setDraftShown(Object.keys(edits).length > 0);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const current = updates.find((u) => u.id === selected);
  const storedKey = `${current?.stored}-${current?.currentRevision}`;

  useEffect(() => {
    setNotice(null);
    setOpenCase(null);
  }, [selected]);

  useEffect(() => {
    setDrafts({});
    void fetchReview(selected, {});
  }, [selected, storedKey, fetchReview]);

  const save = async () => {
    if (!review?.stored || review.revision === undefined) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.saveRevision(selected, review.revision, drafts);
      if (!result.ok) setError(result.error);
      else {
        setNotice(`Saved as revision ${result.revision}.`);
        setDrafts({});
        onChanged();
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  };

  const options = updates.map((u) => ({ label: `${u.id} · ${u.summary}`, value: u.id }));
  const openRow = openCase ? review?.view.rows.find((r) => r.caseId === openCase) : undefined;
  const openDetail = openCase ? review?.details[openCase] : undefined;
  const isDraft = Object.keys(drafts).length > 0;
  const proposed = (key: string, fallback: number) => {
    const value = review?.stored ? review.view.changes.find((c) => c.key === key)?.to : undefined;
    return value ? value.split(' ')[0] ?? String(fallback) : String(fallback);
  };

  return (
    <Stack space="space.200">
      <Heading size="medium">Software update review</Heading>
      <SectionMessage appearance="discovery" title="Sample approval">
        <Text>
          A fictional M1 AEBS approval with invented lab results, all labelled SAMPLE. Only the case matrix comes from
          UN R152.
        </Text>
      </SectionMessage>

      <Stack space="space.050">
        <Label labelFor="warrant-update">Update</Label>
        <Select
          inputId="warrant-update"
          options={options}
          value={options.find((o) => o.value === selected)}
          onChange={(option: { value: string } | null) => option && setSelected(option.value)}
        />
      </Stack>

      {review?.stored ? (
        <Text>
          <Strong>{selected}</Strong> · <Link href={`/browse/${review.issueKey ?? ''}`}>{review.issueKey ?? ''}</Link> ·
          revision {review.revision} · build {review.buildId}
        </Text>
      ) : (
        review && <Text>Load the sample to save revisions and create re-test tasks.</Text>
      )}

      {current && current.editable.length > 0 && (
        <Stack space="space.100">
          {current.editable.map((p) => (
            <Stack key={p.key} space="space.050">
              <Label labelFor={`edit-${p.key}`}>
                Proposed {p.key} ({p.unit}, {p.lo}–{p.hi})
              </Label>
              <Textfield
                id={`edit-${p.key}`}
                name={p.key}
                type="number"
                width="small"
                value={drafts[p.key] ?? proposed(p.key, p.proposed)}
                onChange={(e) => setDrafts({ ...drafts, [p.key]: String(e.target.value ?? '') })}
              />
            </Stack>
          ))}
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Button onClick={() => void fetchReview(selected, drafts)} isDisabled={loading || !isDraft}>
              Preview draft
            </Button>
            {review?.stored && (
              <Button appearance="primary" onClick={() => void save()} isDisabled={loading || !isDraft}>
                Save as revision {(review.revision ?? 0) + 1}
              </Button>
            )}
            <Button
              onClick={() => {
                setDrafts({});
                void fetchReview(selected, {});
              }}
              isDisabled={loading || (!isDraft && !draftShown)}
            >
              Reset
            </Button>
          </Inline>
          {draftShown && <Text>Showing a draft. Nothing is saved until you save it as a revision.</Text>}
        </Stack>
      )}

      {notice && (
        <SectionMessage appearance="success" title={notice}>
          <Text>The case table below shows the new revision.</Text>
        </SectionMessage>
      )}

      {error && (
        <SectionMessage appearance="error" title="That did not work">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {loading && !review && (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Evaluating" />
          <Text>Evaluating…</Text>
        </Inline>
      )}

      {review && (
        <Stack space="space.150">
          <Stack space="space.050">
            <Heading size="small">{review.view.headline}</Heading>
            <Text>
              <Strong>{review.view.summary}</Strong>
            </Text>
            {[...review.view.changes, ...review.view.componentChanges].map((c) => (
              <Text key={c.key}>
                {c.key}: {c.from} → {c.to}
              </Text>
            ))}
          </Stack>
          {review.view.activationRangeChanged && (
            <SectionMessage appearance="warning" title="Changed activation range requires review">
              <Text>A parameter that bounds where AEB activates changed. Warrant does not judge this; a reviewer must.</Text>
            </SectionMessage>
          )}
          <CaseTable review={review} onOpen={setOpenCase} />
          {review.stored && !draftShown && (
            <ConfirmTasks review={review} updateId={selected} onDone={() => fetchReview(selected, {})} />
          )}
          {review.stored && !draftShown && (
            <PasteResult
              example={review.example}
              caseLabel={(id) => review.view.rows.find((r) => r.caseId === id)?.caseLabel ?? id}
              onImported={() => fetchReview(selected, {})}
            />
          )}
        </Stack>
      )}

      <ModalTransition>
        {review && openRow && openDetail && (
          <EvidenceDrawer
            row={openRow}
            detail={openDetail}
            canResolve={review.stored && !draftShown}
            onClose={() => setOpenCase(null)}
            onChanged={() => fetchReview(selected, {})}
          />
        )}
      </ModalTransition>
    </Stack>
  );
}
