import React, { useState } from 'react';
import { Button, Heading, Inline, Label, List, ListItem, SectionMessage, Stack, Text, TextArea } from '@forge/react';
import type { ImportOutcome } from '../evidence/import';
import { RUN_COLUMNS } from '../evidence/run-row';
import { api, message } from './api';
import { ResultFiles } from './ResultFiles';

const CHECK_TEXT: Record<string, string> = {
  'impact-speed': 'impact speed',
  'warning-timing': 'warning timing',
  'warning-modes': 'warning modes',
  'braking-demand': 'braking demand',
  activation: 'activation',
};
const SHOWN = 12;

export function PasteResult({
  updateId,
  example,
  caseLabel,
  onImported,
}: {
  updateId: string;
  /** A failed run to try, for the sample only. */
  example: string | undefined;
  caseLabel: (caseId: string) => string;
  onImported: () => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  const submit = async () => {
    setBusy(true);
    setOutcome(null);
    try {
      const result = await api.importRuns(updateId, text);
      setOutcome(result);
      if (result.ok) {
        setText('');
        await onImported();
      }
    } catch (e) {
      setOutcome({ ok: false, errors: [message(e)] });
    } finally {
      setBusy(false);
    }
  };

  const failures = outcome?.ok ? outcome.imported.filter((r) => r.failedChecks.length > 0) : [];
  return (
    <Stack space="space.100">
      <Heading size="small">Add test results</Heading>
      <Text>
        Paste one row per run with the header row, from a spreadsheet or a CSV file; up to 100 at once. The sheet under
        Re-test tasks has the right columns. Warrant checks every row first, and the rules decide what each run means.
      </Text>
      {example && (
        <Inline>
          <Button onClick={() => setText(example)} isDisabled={busy}>
            Fill in a sample failed run
          </Button>
        </Inline>
      )}
      <ResultFiles updateId={updateId} onText={setText} />
      <Label labelFor="warrant-paste">Result rows</Label>
      <TextArea
        id="warrant-paste"
        name="result"
        isMonospaced
        minimumRows={5}
        maxLength={40000}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Inline space="space.100" shouldWrap>
        <Button appearance="primary" onClick={() => void submit()} isDisabled={busy || text.trim() === ''}>
          {busy ? 'Adding…' : 'Add results'}
        </Button>
      </Inline>
      <Text>Columns: {RUN_COLUMNS.join(', ')}</Text>
      {outcome?.ok && outcome.imported.length > 0 && (
        <SectionMessage
          appearance={failures.length > 0 ? 'warning' : 'success'}
          title={outcome.imported.length === 1 ? `Added ${outcome.imported[0]!.ref}` : `Added ${outcome.imported.length} results`}
        >
          <Text>
            {failures.length === 0
              ? 'Every check passed.'
              : `${failures.length} of ${outcome.imported.length} failed.`}{' '}
            The test table shows what it means.
          </Text>
          {failures.slice(0, SHOWN).map((r) => (
            <Text key={r.ref}>
              {r.ref}, {caseLabel(r.caseId)}: failed {r.failedChecks.map((c) => CHECK_TEXT[c] ?? c).join(', ')}.
            </Text>
          ))}
          {outcome.alreadyThere.length > 0 && <Text>Already there, not changed: {outcome.alreadyThere.join(', ')}.</Text>}
        </SectionMessage>
      )}
      {outcome?.ok && outcome.imported.length === 0 && (
        <SectionMessage appearance="information" title="Already there">
          <Text>Warrant already holds {outcome.alreadyThere.join(', ')}. Nothing changed.</Text>
        </SectionMessage>
      )}
      {outcome && !outcome.ok && (
        <SectionMessage appearance="error" title="Nothing was added">
          <List type="unordered">
            {outcome.errors.slice(0, SHOWN).map((e) => (
              <ListItem key={e}>{e}</ListItem>
            ))}
          </List>
          {outcome.errors.length > SHOWN && <Text>And {outcome.errors.length - SHOWN} more.</Text>}
        </SectionMessage>
      )}
    </Stack>
  );
}
