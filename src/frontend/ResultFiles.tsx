import React, { useState } from 'react';
import { Button, Inline, List, ListItem, Stack, Text } from '@forge/react';
import type { ResultFile } from '../evidence/files';
import { api, message } from './api';

/** Filled sheets on the update or its re-test tasks. Picking one fills the text box; nothing is added yet. */
export function ResultFiles({ updateId, onText }: { updateId: string; onText: (text: string) => void }) {
  const [files, setFiles] = useState<ResultFile[] | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const during = async (work: () => Promise<void>) => {
    setBusy(true);
    setSaid(null);
    try {
      await work();
    } catch (e) {
      setSaid(message(e));
    } finally {
      setBusy(false);
    }
  };
  const look = () =>
    during(async () => {
      const r = await api.listResultFiles(updateId);
      if (r.ok) setFiles(r.files);
      else setSaid(r.error);
    });
  const use = (file: ResultFile) =>
    during(async () => {
      const r = await api.readResultFile(updateId, file.id);
      if (r.ok) {
        onText(r.text);
        setSaid(`${file.filename} is in the box below. Check it, then press Add results.`);
      } else setSaid(r.error);
    });

  return (
    <Stack space="space.100">
      <Inline>
        <Button onClick={() => void look()} isDisabled={busy}>
          {files ? 'Look again for files in Jira' : 'Take results from a file in Jira'}
        </Button>
      </Inline>
      {files?.length === 0 && <Text>No CSV or text file is attached to the update or its re-test tasks.</Text>}
      {files && files.length > 0 && (
        <List type="unordered">
          {files.map((f) => (
            <ListItem key={f.id}>
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Text>
                  {f.filename}, on {f.issueKey} since {f.created.slice(0, 10)}
                </Text>
                <Button appearance="subtle" spacing="compact" onClick={() => void use(f)} isDisabled={busy}>
                  Use
                </Button>
              </Inline>
            </ListItem>
          ))}
        </List>
      )}
      {said && <Text>{said}</Text>}
    </Stack>
  );
}
