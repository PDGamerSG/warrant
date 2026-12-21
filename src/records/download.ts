// The files a user can save on their own computer: the same ones Warrant attaches to the
// work item. Whoever can open the update can save them.

import { sheetFile } from '../evidence/files';
import { assessmentFile, dossierFile, type PostDeps } from './post';

export type FileKind = 'dossier' | 'record' | 'sheet';

const TYPES: Record<FileKind, string> = { dossier: 'application/pdf', record: 'application/json', sheet: 'text/csv' };

export type FileToSave = { ok: true; name: string; type: string; /** The bytes, as a page can receive them. */ base64: string } | { ok: false; error: string };

export async function fileToSave(deps: Pick<PostDeps, 'store'>, updateId: string, kind: FileKind, recordId: string): Promise<FileToSave> {
  const made = await (kind === 'sheet' ? sheetFile(deps, updateId) : kind === 'dossier' ? dossierFile(deps, updateId, recordId) : assessmentFile(deps, updateId, recordId));
  return made.ok ? { ok: true, name: made.file.name, type: TYPES[kind], base64: Buffer.from(made.file.text).toString('base64') } : made;
}
