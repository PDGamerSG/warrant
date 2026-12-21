import React, { useState } from 'react';
import { Button, DynamicTable, Heading, Inline, Label, Lozenge, Stack, Strong, Text, TextArea } from '@forge/react';
import { api, message, type UpdateReview } from './api';
import { Pace } from './Pace';
import { SaveFile } from './SaveFile';

/** The runs to drive in track order, and the sheet the lab fills in. */
export function TestDay({ review, updateId, onChanged }: { review: UpdateReview; updateId: string; onChanged: () => Promise<void> }) {
  const { plan, revision = 1, issueKey = updateId } = review;
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const attach = async () => {
    setBusy(true);
    try {
      const r = await api.attachSheet(updateId);
      setSaid(r.ok ? `${r.name} is attached to ${r.issueKey}.` : r.error);
    } catch (e) {
      setSaid(message(e));
    } finally {
      setBusy(false);
    }
  };

  if (plan.runs === 0) return null;
  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="small">Plan for the test track: {plan.runs} runs</Heading>
        <Text>Ordered so that the load and the target change as rarely as possible.</Text>
      </Stack>
      <Pace review={review} onSaved={onChanged} />
      {plan.blocks.map((b, i) => (
        <Stack key={b.title} space="space.050">
          <Strong>
            {i + 1}. {b.title}: {b.runs} {b.runs === 1 ? 'run' : 'runs'}
          </Strong>
          <Text>{b.setup}</Text>
          <DynamicTable
            head={{
              cells: [
                { key: 'case', content: 'Test' },
                { key: 'runs', content: 'Runs' },
                { key: 'speed', content: 'Vehicle speed' },
                { key: 'target', content: 'Target' },
                { key: 'limit', content: 'Highest impact speed' },
              ],
            }}
            rows={b.items.map((item) => ({
              key: item.caseId,
              cells: [
                {
                  key: 'case',
                  content: item.onHold ? (
                    <Inline space="space.100" alignBlock="center">
                      <Text>{item.caseLabel}</Text>
                      <Lozenge appearance="removed">On hold</Lozenge>
                    </Inline>
                  ) : (
                    item.caseLabel
                  ),
                },
                { key: 'runs', content: String(item.runs) },
                { key: 'speed', content: item.subject },
                { key: 'target', content: item.target },
                { key: 'limit', content: item.limitKph === 0 ? 'no impact' : `${item.limitKph} km/h` },
              ],
            }))}
          />
        </Stack>
      ))}
      {sheet ? (
        <Stack space="space.050">
          <Label labelFor="warrant-sheet">Sheet for the lab</Label>
          <Text>
            One row per run, with the build, the variant and the test filled in. Copy it into a spreadsheet; the lab fills the
            rest. Then paste the whole sheet under Add results, or attach it to the work item and pick it there.
          </Text>
          <TextArea id="warrant-sheet" name="sheet" isMonospaced isReadOnly minimumRows={8} value={plan.sheet} />
        </Stack>
      ) : (
        <Inline space="space.100" shouldWrap>
          <Button onClick={() => void attach()} isDisabled={busy}>
            {busy ? 'Attaching…' : `Attach the sheet for the lab to ${issueKey}`}
          </Button>
          <Button appearance="subtle" onClick={() => setSheet(true)}>
            Show the sheet
          </Button>
        </Inline>
      )}
      <Inline>
        <SaveFile updateId={updateId} kind="sheet" name={`${updateId}-r${revision}-lab-sheet.csv`} type="text/csv" />
      </Inline>
      {said && <Text>{said}</Text>}
    </Stack>
  );
}
