import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  Heading,
  Inline,
  Label,
  Link,
  ModalTransition,
  SectionMessage,
  SectionMessageAction,
  Select,
  Spinner,
  Stack,
  Strong,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  xcss,
} from '@forge/react';
import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import type { CaseState } from '../engine/types';
import { trackDays } from '../engine/track';
import type { SaveOutcome } from '../updates/revisions';
import { segmentFor } from '../view/map-view';
import { plainChange } from '../view/value-grid';
import { api, failed, message, type Surroundings, type UpdateReview, type UpdateSummary } from './api';
import { Assessment } from './Assessment';
import { Assumptions } from './Assumptions';
import { CaseTable, PreviewTable } from './CaseTable';
import { EvidenceDrawer } from './EvidenceDrawer';
import { Fleet } from './Fleet';
import { History } from './History';
import { Line } from './Line';
import { ModeledCases } from './ModeledCases';
import { NewUpdate } from './NewUpdate';
import { NewVersion } from './NewVersion';
import { NextStep } from './NextStep';
import { PasteResult } from './PasteResult';
import { Person } from './Person';
import { ReleaseRisks } from './ReleaseRisks';
import { RetestTasks } from './RetestTasks';
import { StartOver } from './StartOver';
import { ValueEditor } from './ValueEditor';

const assumedIn = (rows: ReadonlyArray<{ state: CaseState }>) => rows.filter((r) => r.state === 'carried-forward-under-assumption').length;

const panel = xcss({ paddingBlockStart: 'space.150', width: '100%' });
const grow = xcss({ flexGrow: 1, minWidth: '320px' });

export function UpdatePanel({
  updates,
  selected,
  onSelect: setSelected,
  ready,
  spaceId,
  spaceMissing,
  onChanged,
  onRelease,
}: {
  updates: UpdateSummary[];
  selected: string;
  onSelect: (updateId: string) => void;
  /** Whether the database can be used. */
  ready: boolean;
  /** The space picked on the Apps-menu page; null inside a space. */
  spaceId: string | null;
  /** On the Apps-menu page, before a space is picked. */
  spaceMissing: boolean;
  onChanged: () => void;
  /** Opens the release check with these updates. */
  onRelease: (updateIds: string[]) => void;
}) {
  const [review, setReview] = useState<UpdateReview | null>(null);
  /** Read after the answer, because it goes through every other update and vehicle. */
  const [around, setAround] = useState<Surroundings | null>(null);
  /** Without that answer, the page must not look as if there were no conflict. */
  const [aroundFailed, setAroundFailed] = useState(false);
  const [parameter, setParameter] = useState<string | null>(null);
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openCase, setOpenCase] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  /** Counts the reviews read, so that the history is read again with each. */
  const [reads, setReads] = useState(0);
  // Only the newest request may change the page: a slow answer for another update is dropped.
  const latest = useRef(0);

  const refresh = useCallback(async (updateId: string) => {
    const mine = ++latest.current;
    setLoading(true);
    setError(null);
    setDeleted(false);
    try {
      const result = await api.getUpdateReview(updateId);
      if (mine !== latest.current) return;
      if (failed(result)) {
        setReview(null);
        setError(result.error);
        setDeleted(result.deleted === true);
      } else {
        setReview(result);
        setReads((n) => n + 1);
        setValue(null);
        setAroundFailed(false);
        // After starting over, the other updates are gone too.
        if (!result.stored) setAround(null);
        else {
          api
            .getSurroundings(updateId)
            .then((r) => mine === latest.current && (failed(r) ? setAroundFailed(true) : setAround(r)))
            .catch(() => mine === latest.current && setAroundFailed(true));
        }
      }
    } catch (e) {
      if (mine === latest.current) setError(message(e));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, []);

  const current = updates.find((u) => u.id === selected);
  const storedKey = `${selected}-${current?.stored}-${current?.currentRevision}`;
  const loadedKey = useRef('');

  useEffect(() => {
    setNotice(null);
    setOpenCase(null);
    setParameter(null);
    setReview(null);
    setAround(null);
  }, [selected]);

  useEffect(() => {
    if (loadedKey.current === storedKey) return;
    loadedKey.current = storedKey;
    void refresh(selected);
  }, [selected, storedKey, refresh]);

  const maps = review?.maps ?? [];
  const map = maps.find((m) => m.parameter === parameter) ?? maps[0] ?? null;
  const text = value ?? String(map?.proposed ?? '');
  const at = map && text.trim() !== '' ? segmentFor(map, Number(text)) : undefined;
  const isDraft = map !== null && at !== undefined && Number(text) !== map.proposed;
  const trying = isDraft ? `${map.label.toLowerCase()} ${text} ${map.unit}` : null;

  const save = () => map && keep((revision) => api.saveRevision(selected, revision, { [map.parameter]: text }));
  const rebase = () => keep((revision) => api.rebaseUpdate(selected, revision));

  /** Saves the next revision, whichever way, and shows it. */
  const keep = async (next: (revision: number) => Promise<SaveOutcome>) => {
    if (!review?.stored || review.revision === undefined) return;
    setLoading(true);
    setError(null);
    try {
      const result = await next(review.revision);
      if (result.ok) {
        // The list will report the new revision; this review already has it.
        loadedKey.current = `${selected}-true-${result.revision}`;
        await refresh(selected);
        setNotice(`Saved as revision ${result.revision}.`);
        onChanged();
      } else {
        setError(result.error);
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
  const labelOf = (id: string) => review?.view.rows.find((r) => r.caseId === id)?.caseLabel ?? id;
  const total = review?.view.rows.length ?? 0;
  const kept = review?.view.rows.filter((r) => r.state.startsWith('carried-forward')).length ?? 0;
  const held = review?.view.rows.filter((r) => r.state === 'on-hold').length ?? 0;
  const shown =
    isDraft && at
      ? { kept: at.supported, runs: at.runsNeeded, held: at.onHold, assumed: assumedIn(Object.values(at.cases)) }
      : { kept, runs: review?.newRunsNeeded ?? 0, held, assumed: assumedIn(review?.view.rows ?? []) };
  const perDay = review?.pace?.runsPerDay;
  const track = perDay ? { days: trackDays(shown.runs, perDay), all: trackDays(total * 2, perDay) } : null;
  const rests = [
    shown.assumed === 0
      ? ''
      : `${shown.kept === 1 ? 'It counts' : shown.assumed === shown.kept ? `All ${shown.kept} count` : `${shown.assumed} of the ${shown.kept} ${shown.assumed === 1 ? 'counts' : 'count'}`} by assumption: an engineer accepted a range.`,
    trying && shown.held > 0 ? `${shown.held} ${shown.held === 1 ? 'test is' : 'tests are'} on hold, because a run failed.` : '',
    track && shown.runs > 0
      ? `At ${perDay} ${perDay === 1 ? 'run' : 'runs'} a day, the new runs take ${track.days} ${track.days === 1 ? 'day' : 'days'} on the test track${track.days < track.all ? `, not ${track.all}` : ''}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  // In plain words, also for a value that is only being tried.
  const plain = maps.flatMap((m) => plainChange(m, trying && m === map ? Number(text) : m.proposed) ?? []);
  const labels = new Map(review?.view.rows.map((r) => [r.caseId, r.caseLabel]));
  const changes = review ? [...review.view.changes, ...review.view.componentChanges] : [];

  return (
    <Stack space="space.200">
      <Inline space="space.150" alignBlock="end" shouldWrap rowSpace="space.100">
        <Box xcss={grow}>
          <Stack space="space.050">
            <Label labelFor="warrant-update">Software update</Label>
            <Select
              inputId="warrant-update"
              options={options}
              value={options.find((o) => o.value === selected)}
              onChange={(option: { value: string } | null) => option && setSelected(option.value)}
            />
          </Stack>
        </Box>
        {review?.stored && <Button onClick={() => setAdding(true)}>Assess another change</Button>}
      </Inline>

      {notice && (
        <SectionMessage appearance="success" title={notice}>
          <Text>The answer below is for the new revision.</Text>
        </SectionMessage>
      )}
      {error && (
        <SectionMessage appearance="error" title={deleted ? 'The Jira work item is gone' : 'That did not work'}>
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {loading && !review && (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Deciding the tests" />
          <Text>Deciding the tests…</Text>
        </Inline>
      )}

      {review && (
        <Stack space="space.300">
          <Stack space="space.150">
            <Stack space="space.050">
              <Heading size="large">
                {trying && at
                  ? `With ${trying}: ${at.supported} of ${total} tests still count, ${at.runsNeeded} new ${at.runsNeeded === 1 ? 'run' : 'runs'}`
                  : review.view.headline}
              </Heading>
              <Line>
                {plain.length > 0
                  ? `${plain.join(' ')} `
                  : changes.length > 0
                    ? `${changes.map((c) => `${c.label} ${c.from} to ${c.to}`).join(' · ')}. `
                    : 'No change from the approved software. '}
              </Line>
              <Line>
                Before it could be sold, this vehicle passed {total} braking tests{review.approval.runs === total * 2 ? ', two runs each' : ` in ${review.approval.runs} runs`}.
                That is its approval{review.approval.sample ? '' : ` (${review.approval.id})`}.
              </Line>
              {rests && <Line>{rests}</Line>}
              {review.stored ? (
                <Line>
                  <Link href={`/browse/${review.issueKey ?? ''}`}>{review.issueKey ?? ''}</Link> · revision {review.revision} ·
                  build {review.buildId}
                  {trying ? ` · saved: ${changes.map((c) => `${c.label.toLowerCase()} ${c.to}`).join(', ') || 'no change'}` : ''}
                  {review.canEdit ? '' : ' · you can read this update but not change it'}
                </Line>
              ) : (
                <Line>
                  This is a preview you can already try.{' '}
                  {!ready
                    ? 'Saving works once Warrant is ready.'
                    : spaceMissing
                      ? 'To save values and create tasks, choose a Jira space for new work items and load the sample.'
                      : 'Load the sample above to save values and create tasks.'}
                </Line>
              )}
            </Stack>
          </Stack>

          {review.movedOn && (
            <SectionMessage appearance="warning" title="The approved software has moved on">
              <Text>
                An extension was granted since: {review.movedOn.rxswin}, build {review.movedOn.build}. This update is still compared with the software
                before it.
              </Text>
              {review.canEdit && <SectionMessageAction onClick={() => void rebase()}>Put this change on the newest software</SectionMessageAction>}
            </SectionMessage>
          )}
          {aroundFailed && (
            <SectionMessage appearance="warning" title="Other updates and vehicles could not be checked">
              <Text>Whether this update fits into one release with the others is not known right now. Reload the page to check again.</Text>
            </SectionMessage>
          )}
          <ReleaseRisks risks={around?.risks ?? []} name={selected} onCheck={(other) => onRelease([selected, other])} />
          {!trying &&
            review.view.openVersions.map((v) => (
              <NewVersion key={v.component} version={v} approvalId={review.approval.id} canState={review.stored && review.canEdit} onStated={() => refresh(selected)} />
            ))}
          {review.view.activationRangeChanged && (
            <SectionMessage appearance="warning" title="The speed range of emergency braking changed">
              <Text>Warrant does not judge this. A reviewer has to look at it.</Text>
            </SectionMessage>
          )}
          {review.view.failedRuns && (
            <SectionMessage
              appearance={review.view.failedRuns.aboveLimit ? 'error' : 'information'}
              title={review.view.failedRuns.aboveLimit ? 'Too many failed runs' : 'Failed runs so far'}
            >
              <Text>{review.view.failedRuns.text}</Text>
            </SectionMessage>
          )}

          {map && (
            <ValueEditor
              updateId={selected}
              maps={maps}
              map={map}
              text={text}
              at={at}
              saved={segmentFor(map, map.proposed)}
              labels={labels}
              nextRevision={(review.revision ?? 0) + 1}
              canSave={review.stored && review.canEdit}
              busy={loading}
              onParameter={(key) => {
                setParameter(key);
                setValue(null);
              }}
              onChange={setValue}
              onSave={() => void save()}
              onReset={() => setValue(null)}
            >
              {ready && review.stored && selected === 'U-102' && <NextStep loaded={updates.map((u) => `${u.id}:${u.stored}`).join(' ')} />}
            </ValueEditor>
          )}
          {review.view.declarations.map((d) => (
            <SectionMessage key={d.item} appearance="information" title={`${d.item}: ${d.says}`}>
              {d.byAccount ? (
                <Inline space="space.050" alignBlock="center" shouldWrap>
                  <Text>By</Text>
                  <Person accountId={d.by} />
                  <Text>on {d.date}. {d.basis} The answer above rests on this.</Text>
                </Inline>
              ) : (
                <Text>
                  By {d.by} on {d.date}. {d.basis} The answer above rests on this.
                </Text>
              )}
            </SectionMessage>
          ))}

          {/* Where nothing of the change exists on another vehicle, there is nothing to look at. */}
          <Fleet
            rows={(around?.fleet ?? []).filter((r) => r.found !== 'not-there')}
            spaceId={spaceId}
            onCreated={(id) => {
              onChanged();
              setSelected(id);
            }}
          />

          <Tabs id="warrant-tabs">
            <TabList>
              <Tab>Tests</Tab>
              <Tab>Re-test tasks</Tab>
              <Tab>Add results</Tab>
              <Tab>Assumptions</Tab>
              <Tab>Assessment</Tab>
              <Tab>History</Tab>
              <Tab>Help</Tab>
            </TabList>
            <TabPanel>
              <Box xcss={panel}>
                {isDraft && at ? <PreviewTable review={review} at={at} /> : <CaseTable review={review} onOpen={setOpenCase} />}
                <NotDecided questions={review.notDecided} />
              </Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={panel}>
                {review.stored && review.canEdit ? (
                  <RetestTasks review={review} trying={trying} updateId={selected} onDone={() => refresh(selected)} />
                ) : (
                  <ReviewerOnly review={review} what="create re-test tasks" />
                )}
              </Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={panel}>
                {review.stored && review.canEdit ? (
                  <PasteResult
                    updateId={selected}
                    examples={review.examples}
                    caseLabel={labelOf}
                    cases={review.approval.cases}
                    known={{ build: review.buildId ?? '', variant: review.approval.vehicleVariant, test_plan: review.approval.testPlanRevision }}
                    onImported={() => refresh(selected)}
                  />
                ) : (
                  <ReviewerOnly review={review} what="add results" />
                )}
              </Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={panel}>
                <Assumptions key={review.approval.id} review={review} onChanged={() => refresh(selected)} />
              </Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={panel}>
                {review.stored ? (
                  <Assessment key={selected} review={review} updateId={selected} onSaved={() => refresh(selected)} />
                ) : (
                  <ReviewerOnly review={review} what="save an assessment" />
                )}
              </Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={panel}>
                {review.stored ? (
                  <History updateId={selected} version={String(reads)} />
                ) : (
                  <Text>The history starts when the sample is loaded.</Text>
                )}
              </Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={panel}>
                <ModeledCases cases={review.approval.cases} />
              </Box>
            </TabPanel>
          </Tabs>

          {review.approval.sample ? (
            <Text>
              <Strong>Sample data.</Strong> The approval, the lab reports and the runs are fictional. The tests and the limits
              come from UN R152. Warrant supports the reviewer's decision; it does not approve anything.
            </Text>
          ) : (
            <Text>
              Assessed against {review.approval.name}. The tests and the limits come from {review.approval.regulation}. Warrant supports the reviewer's
              decision; it does not approve anything.
            </Text>
          )}
        </Stack>
      )}

      {current?.approvalId === SAMPLE_APPROVAL_ID && (review?.stored || deleted) && (
        <StartOver
          onDone={() => {
            loadedKey.current = '';
            setReview(null);
            setSelected('U-102');
            onChanged();
          }}
        />
      )}

      <ModalTransition>
        {adding && review && (
          <NewUpdate
            approvalId={review.approval.id}
            spaceId={spaceId}
            onClose={() => setAdding(false)}
            onCreated={(updateId) => {
              setAdding(false);
              onChanged();
              setSelected(updateId);
            }}
          />
        )}
      </ModalTransition>
      <ModalTransition>
        {review && openRow && openDetail && (
          <EvidenceDrawer
            updateId={selected}
            row={openRow}
            detail={openDetail}
            canResolve={review.stored && review.canEdit}
            onClose={() => setOpenCase(null)}
            onChanged={() => refresh(selected)}
          />
        )}
      </ModalTransition>
    </Stack>
  );
}

/** The rest of the regulation, so that the table above never reads as the whole answer. */
function NotDecided({ questions }: { questions: UpdateReview['notDecided'] }) {
  if (questions.length === 0) return null;
  return (
    <Stack space="space.050">
      <Heading size="small">Warrant does not decide these. An engineer has to.</Heading>
      {questions.map((q) => (
        <Text key={q.title}>
          <Strong>{q.title}:</Strong> {q.why}
        </Text>
      ))}
    </Stack>
  );
}

function ReviewerOnly({ review, what }: { review: UpdateReview; what: string }) {
  return (
    <Text>
      {review.stored ? `Only people who can edit ${review.issueKey} can ${what}.` : `Load the sample first to ${what}.`}
    </Text>
  );
}
