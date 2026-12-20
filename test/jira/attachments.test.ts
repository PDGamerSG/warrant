// The one request Warrant writes out by hand: a file as multipart/form-data. It is
// parsed back with the platform's own parser, not compared with a string.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestJira = vi.hoisted(() => vi.fn());
vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ requestJira }), asApp: () => ({ requestJira }) },
  NeedsAuthenticationError: class extends Error {},
  route: (parts: TemplateStringsArray, ...values: string[]) => String.raw({ raw: parts }, ...values.map(encodeURIComponent)),
}));

import { ForgeJira } from '../../src/jira/forge-jira';

const answer = (status: number, body: unknown) =>
  requestJira.mockResolvedValueOnce(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

beforeEach(() => requestJira.mockReset());

describe('files on a work item', () => {
  it('sends one file that arrives unchanged, also with quotes, line breaks and other scripts', async () => {
    const text = '{\n  "note": "“0.4 m” off, \\"late\\"; 試験 ü"\n}\n';
    answer(200, []);
    await new ForgeJira().attach('10042', { name: 'U-102-A1.json', text });
    const [path, init] = requestJira.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    expect(path).toBe('/rest/api/3/issue/10042/attachments');
    expect(init.headers['X-Atlassian-Token']).toBe('no-check');
    const form = await new Response(init.body, { headers: init.headers }).formData();
    expect(form.getAll('file')).toHaveLength(1);
    const file = form.get('file') as File;
    expect([file.name, file.type.split(';')[0]]).toEqual(['U-102-A1.json', 'application/json']);
    expect(await file.text()).toBe(text);
  });

  it('sends a PDF byte for byte', async () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    answer(200, []);
    await new ForgeJira().attach('10042', { name: 'U-102-A1-dossier.pdf', text: bytes });
    const [, init] = requestJira.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    const file = (await new Response(init.body, { headers: init.headers }).formData()).get('file') as File;
    expect(file.type).toBe('application/pdf');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);
  });

  it.each(['a"b.json', 'a\r\nb.json', '../x.json', ''])('refuses the file name %j', async (name) => {
    await expect(new ForgeJira().attach('1', { name, text: 'x' })).rejects.toThrow('Invalid file name.');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('passes on what Jira says when attachments are switched off', async () => {
    answer(403, { errorMessages: ['Attachments are disabled.'] });
    await expect(new ForgeJira().attach('1', { name: 'a.csv', text: 'x' })).rejects.toThrow('Jira 403: Attachments are disabled.');
  });

  it('lists the files with the work item they are on', async () => {
    answer(200, { issues: [{ id: '7', key: 'KAN-7', fields: { attachment: [{ id: '31', filename: 'r.csv', size: 12, created: '2026-12-19T10:00:00.000+0000' }] } }, { id: '8', key: 'KAN-8', fields: {} }] });
    expect(await new ForgeJira().listAttachments(['7', '8'])).toEqual([
      { id: '31', issueId: '7', issueKey: 'KAN-7', filename: 'r.csv', bytes: 12, created: '2026-12-19T10:00:00.000+0000' },
    ]);
    expect(await new ForgeJira().listAttachments([])).toEqual([]);
  });

  it('reads the file itself, not the address it redirects to', async () => {
    answer(200, 'test,build\n');
    expect(await new ForgeJira().readAttachment('31')).toBe('test,build\n');
    expect(requestJira.mock.calls[0]![0]).toBe('/rest/api/3/attachment/content/31?redirect=false');
    await expect(new ForgeJira().readAttachment('31/../../x')).rejects.toThrow('Invalid attachment ID.');
  });
});
