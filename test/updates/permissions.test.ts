import { describe, expect, it } from 'vitest';
import { loadSample } from '../../src/sample/loader';
import { openUpdate, reviewerFor } from '../../src/updates/access';
import { PLAN, fakeDeps } from '../fakes/deps';

async function loaded() {
  const f = fakeDeps();
  await loadSample(f.deps, PLAN);
  return { ...f, issueId: (await f.store.getUpdate('U-102'))!.issueId };
}

describe('who can see and change an update', () => {
  it('opens an update for someone who can open its issue', async () => {
    const f = await loaded();
    expect(await openUpdate(f.deps, 'U-102')).toEqual({ ok: true, canEdit: true });
  });

  it('hides an update whose issue the viewer cannot open', async () => {
    const f = await loaded();
    f.jira.hidden.add(f.issueId);
    expect(await openUpdate(f.deps, 'U-102')).toEqual({ ok: false, error: 'You cannot open the Jira issue behind U-102. Ask for access to its space.' });
  });

  it('lets a viewer without edit permission read but not decide', async () => {
    const f = await loaded();
    f.jira.readOnly.add(f.issueId);
    expect(await openUpdate(f.deps, 'U-102')).toEqual({ ok: true, canEdit: false });
    expect(await reviewerFor(f.deps, 'U-102')).toEqual({
      ok: false,
      error: 'Only people who can edit KAN-2 can change U-102.',
    });
  });

  it('treats an update that is not stored as a preview anyone can open', async () => {
    expect(await openUpdate(fakeDeps().deps, 'U-102')).toEqual({ ok: true, canEdit: false });
    expect(await reviewerFor(fakeDeps().deps, 'U-102')).toMatchObject({ ok: false });
  });
});
