import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Heading,
  Inline,
  Label,
  Link,
  ModalTransition,
  SectionMessage,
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
import { segmentFor } from '../view/map-view';
import { api, failed, message, type UpdateReview, type UpdateSummary } from './api';
import { Assessment } from './Assessment';
import { CaseTable, PreviewTable } from './CaseTable';
import { EvidenceDrawer } from './EvidenceDrawer';
import { ModeledCases } from './ModeledCases';
import { PasteResult } from './PasteResult';
import { RetestTasks } from './RetestTasks';
import { Stats } from './Stat';
import { ValueEditor } from './ValueEditor';
import { ValueMap } from './ValueMap';

const panel = xcss({ paddingBlockStart: 'space.150', width: '100%' });

export function UpdatePanel({
  updates,
  initialUpdate,
  onChanged,
}: {
  updates: UpdateSummary[];
  initialUpdate: string;
  onChanged: () => void;
}) {
  const [selected, setSelected] = useState(initialUpdate);
  const [review, setReview] = useState<UpdateReview | null>(null);
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openCase, setOpenCase] = useState<string | null>(null);

  const refresh = useCallback(async (updateId: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.getUpdateReview(updateId, {});
      if (failed(result)) {
        setReview(null);
        setError(result.error);
      } else {
        setReview(result);
        setValue(null);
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
    setReview(null);
  }, [selected]);

  useEffect(() => {
    void refresh(selected);
  }, [selected, storedKey, refresh]);

  const map = review?.map ?? null;
  const text = value ?? String(map?.proposed ?? '');
  const at = map && text.trim() !== '' ? segmentFor(map, Number(text)) : undefined;
  const isDraft = map !== null && at !== undefined && Number(text) !== map.proposed;

  const save = async () => {
    if (!map || !review?.stored || review.revision === undefined) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.saveRevision(selected, review.revision, { [map.parameter]: text });
      if (result.ok) {
        // Show the new revision's cases before saying it is saved.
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
  const supported = review?.view.rows.filter((r) => r.state.startsWith('carried-forward')).length ?? 0;
  const onHold = review?.view.rows.filter((r) => r.state === 'on-hold').length ?? 0;
  const shown = isDraft && at ? { supported: at.supported, runs: at.runsNeeded, hold: at.onHold } : { supported, runs: review?.newRunsNeeded ?? 0, hold: onHold };

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Label labelFor="warrant-update">Software update</Label>
        <Select
          inputId="warrant-update"
          options={options}
          value={options.find((o) => o.value === selected)}
          onChange={(option: { value: string } | null) => option && setSelected(option.value)}
        />
      </Stack>

      {notice && (
        <SectionMessage appearance="success" title={notice}>
          <Text>The cases below are evaluated for the new revision.</Text>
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
          <Text>Evaluating the update…</Text>
        </Inline>
      )}

      {review && (
        <Stack space="space.250">
          <Stack space="space.050">
            <Heading size="medium">
              {isDraft && at ? `Trying ${text} ${map.unit}: ${10 - at.supported} of 10 cases need attention` : review.view.headline}
            </Heading>
            <Text>
              {isDraft ? 'Saved: ' : ''}
              {[...review.view.changes, ...review.view.componentChanges]
                .map((c) => `${c.key} ${c.from} to ${c.to}`)
                .join(' · ')}
            </Text>
            {review.stored ? (
              <Text>
                <Link href={`/browse/${review.issueKey ?? ''}`}>{review.issueKey ?? ''}</Link> · revision {review.revision} ·
                build {review.buildId}
                {review.canEdit ? '' : ' · you can read this update but not change it'}
              </Text>
            ) : (
              <Text>Preview. Load the sample above to save revisions and create re-test tasks.</Text>
            )}
          </Stack>

          <Stats
            items={[
              { value: `${shown.supported} of 10`, label: 'cases keep their evidence' },
              { value: String(shown.runs), label: 'new test runs needed' },
              { value: String(shown.hold), label: 'cases on hold' },
            ]}
          />

          {review.view.activationRangeChanged && (
            <SectionMessage appearance="warning" title="Changed activation range requires review">
              <Text>A parameter that bounds where AEB activates changed. Warrant does not judge this; a reviewer must.</Text>
            </SectionMessage>
          )}

          {map && (
            <ValueEditor
              updateId={selected}
              map={map}
              text={text}
              at={at}
              saved={segmentFor(map, map.proposed)}
              nextRevision={(review.revision ?? 0) + 1}
              canSave={review.stored && review.canEdit}
              busy={loading}
              onChange={setValue}
              onSave={() => void save()}
              onReset={() => setValue(null)}
            />
          )}

          <Tabs id="warrant-tabs">
            <TabList>
              <Tab>Cases</Tab>
              <Tab>Value map</Tab>
              <Tab>Re-test tasks</Tab>
              <Tab>Add a result</Tab>
              <Tab>Assessment</Tab>
              <Tab>The ten R152 cases</Tab>
            </TabList>
            <TabPanel>
              <Box xcss={panel}>
                {isDraft && at ? <PreviewTable review={review} at={at} /> : <CaseTable review={review} onOpen={setOpenCase} />}
              </Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={panel}>
                {map ? <ValueMap map={map} /> : <Text>{selected} changes no numeric AEB value, so there is nothing to map.</Text>}
              </Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={panel}>
                {review.stored && review.canEdit ? (
                  <RetestTasks review={review} updateId={selected} onDone={() => refresh(selected)} />
                ) : (
                  <ReviewerOnly review={review} what="create re-test tasks" />
                )}
              </Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={panel}>
                {review.stored && review.canEdit ? (
                  <PasteResult updateId={selected} example={review.example} caseLabel={labelOf} onImported={() => refresh(selected)} />
                ) : (
                  <ReviewerOnly review={review} what="add results" />
                )}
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
                <ModeledCases />
              </Box>
            </TabPanel>
          </Tabs>

          <Text>
            <Strong>Sample data.</Strong> The approval, the lab reports and the runs are fictional. The case matrix and the
            limits come from UN R152. Warrant supports the reviewer's decision; it does not approve anything.
          </Text>
        </Stack>
      )}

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

function ReviewerOnly({ review, what }: { review: UpdateReview; what: string }) {
  return (
    <Text>
      {review.stored ? `Only people who can edit ${review.issueKey} can ${what}.` : `Load the sample first to ${what}.`}
    </Text>
  );
}
