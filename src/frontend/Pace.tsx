import React, { useState } from 'react';
import { Button, Inline, Label, SectionMessage, Stack, Text, Textfield } from '@forge/react';
import { trackDays } from '../engine/track';
import { api, message, type UpdateReview } from './api';

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** The runs in days, at the team's own pace, and the two figures that takes. */
export function Pace({ review, onSaved }: { review: UpdateReview; onSaved: () => Promise<void> }) {
  const { pace, approval, plan } = review;
  const [editing, setEditing] = useState(false);
  const [runs, setRuns] = useState(String(pace?.runsPerDay ?? ''));
  const [after, setAfter] = useState(String(pace?.daysAfter ?? 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.setPace(approval.id, runs, after);
      if (r.ok) {
        setEditing(false);
        await onSaved();
      } else setError(r.error);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Text>
        {pace
          ? `At ${pace.runsPerDay} runs a day${pace.example ? ', an example figure of the sample' : ''}: ${days(trackDays(plan.runs, pace.runsPerDay))} on the track, instead of ${days(trackDays(review.view.rows.length * 2, pace.runsPerDay))} for every test.`
          : 'Say how many runs your team drives in a day, and Warrant shows days on the track and the last day to start for each release.'}
      </Text>
      {editing ? (
        <Stack space="space.100">
          <Inline space="space.150" shouldWrap rowSpace="space.100">
            <Stack space="space.050">
              <Label labelFor="pace-runs">Runs in a day</Label>
              <Textfield id="pace-runs" name="runsPerDay" type="number" width="small" value={runs} onChange={(e) => setRuns(String(e.target.value ?? ''))} />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="pace-after">Working days from the last run to the release</Label>
              <Textfield id="pace-after" name="daysAfter" type="number" width="small" value={after} onChange={(e) => setAfter(String(e.target.value ?? ''))} />
            </Stack>
          </Inline>
          <Text>For the lab report and the authority. Both figures count for every update of this approval. They change no decision.</Text>
          <Inline space="space.100">
            <Button onClick={() => void save()} isDisabled={busy}>
              {busy ? 'Saving…' : 'Save the pace'}
            </Button>
            <Button appearance="subtle" onClick={() => setEditing(false)} isDisabled={busy}>
              Cancel
            </Button>
          </Inline>
        </Stack>
      ) : (
        <Inline>
          <Button appearance="subtle" onClick={() => setEditing(true)}>
            {pace ? 'Change the pace' : 'Set the pace of your team'}
          </Button>
        </Inline>
      )}
      {error && (
        <SectionMessage appearance="error" title="Not saved">
          <Text>{error}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}
