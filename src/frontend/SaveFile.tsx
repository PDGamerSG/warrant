import React, { useState } from 'react';
import { FileCard, Stack, Text } from '@forge/react';
import type { FileKind } from '../records/download';
import { api, message } from './api';

/**
 * Hands the file to the browser from the app's own frame. The file card can also take a Blob
 * and do this itself, but on 21 December 2026 Jira's did not start a download for one.
 */
function save(file: { name: string; type: string; base64: string }): void {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0))], { type: file.type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** A file to save on the own computer. It is made when the download is pressed. */
export function SaveFile({ updateId, kind, recordId, name, type }: { updateId: string; kind: FileKind; recordId?: string; name: string; type: string }) {
  const [error, setError] = useState<string | null>(null);
  const download = async (): Promise<void> => {
    setError(null);
    try {
      const file = await api.getFile(updateId, kind, recordId);
      if (file.ok) save(file);
      else setError(file.error);
    } catch (e) {
      setError(message(e));
    }
  };
  return (
    <Stack space="space.050">
      <FileCard fileName={name} fileType={type} onDownload={download} />
      {error && <Text>{error}</Text>}
    </Stack>
  );
}
