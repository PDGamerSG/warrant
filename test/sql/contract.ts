// What every Store has to do, whatever is behind it. Runs against the in-memory store
// the other tests use, and against SqlStore on a real database, so that the fake
// cannot drift from the real one unnoticed.

import { describe, expect, it } from 'vitest';
import type { Assumption, Resolution, TestRun } from '../../src/engine/types';
import type { AssessmentRecord } from '../../src/records/types';
import { SAMPLE_CATALOG, SAMPLE_RUNS } from '../../src/sample/aeb-sample';
import { operationSubject } from '../../src/approvals/subjects';
import type { Store, StoredRevision, TaskRecord } from '../../src/store/types';

const NOW = Date.parse('2026-12-19T10:00:00Z');
const SAMPLE = 'sample-approval';
const base = (approvalId: string) => ({ approvalId, lineage: 'main', rxswin: 'RX-1' });

let n = 0;
/** Ids that no other test uses, because a database keeps its rows between tests. */
const fresh = () => {
  n += 1;
  return { update: `U-${7000 + n}`, approval: `A-${7000 + n}`, seq: 70_000 + n * 10 };
};

const revision = (updateId: string, number: number, seq: number): StoredRevision => ({
  updateId,
  revision: number,
  fromBuildId: 'base',
  buildId: `${updateId}-b${seq}`,
  buildSeq: seq,
  parameters: { 'aeb.ttc_brake_s': 1.15, 'ivi.theme': 'dark' },
  components: { 'aeb-ctrl': '4.1.0' },
  createdBy: 'account:1',
  createdMs: NOW,
});
const run = (id: string, buildId: string): TestRun => ({ ...SAMPLE_RUNS[0]!, id, buildId, impactSpeed: 12.5, source: { ref: id } });
const resolution = (evidenceId: string): Resolution => ({
  id: `res-${evidenceId}`,
  evidenceId,
  kind: 'setup-fault',
  technicalServiceRef: 'TS-1',
  note: 'Target drifted; “0.4 m” off.',
  reviewer: 'account:1',
  resolvedAt: '2026-12-19T10:00:00.000Z',
});
const assumption = (id: string): Assumption => ({ ...SAMPLE_CATALOG.assumptions[0]!, id, reviewer: 'account:1', byAccount: true, expiresAt: '2027-01-31' });
const record = (updateId: string, vector: { revision: number; evidence: number }, id = `${updateId}-A1`): AssessmentRecord => ({
  id,
  updateId,
  revision: vector.revision,
  vector: { updateId, ...vector, assumptions: 'sample-3', profile: 'R152' },
  digest: 'd'.repeat(64),
  snapshot: { cases: [], runCounts: { car: { performed: 23, failed: 0 } } } as unknown as AssessmentRecord['snapshot'],
  answers: {
    otherSystems: 'Lane keeping.',
    changesFunctions: 'no',
    changesApprovalParameter: 'yes',
    changesInformationPackage: 'no',
    rxswinAfter: 'RX-2',
    affectsType: 'yes',
    approvalSought: 'yes',
    rationale: 'Because.',
    authorityStatus: 'notified-pending',
    authorityReference: '',
  },
  reviewer: 'account:1',
  savedAt: '2026-12-19T10:00:00.000Z',
  supersedesId: null,
});

async function withUpdate(store: Store, approvalId?: string) {
  const ids = fresh();
  const approval = approvalId ?? ids.approval;
  await store.insertRevision(revision(ids.update, 1, ids.seq), base(approval));
  await store.insertUpdate({ id: ids.update, approvalId: approval, summary: 'Brake earlier', issueId: `9${ids.seq}`, issueKey: `KAN-${ids.seq}`, currentRevision: 1 }, NOW);
  return { ...ids, approval };
}

export function storeContract(name: string, open: () => Store): void {
  describe(`${name}: counters and operations`, () => {
    it('never gives the same number twice, also when asked at once', async () => {
      const store = open();
      const counter = `c-${fresh().seq}`;
      const taken = await Promise.all(Array.from({ length: 8 }, () => store.nextSeq(counter)));
      expect([...taken].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(await store.nextSeq(counter, 5)).toBe(13);
      expect(await store.nextSeq(counter)).toBe(14);
    });

    it('gives one operation per subject and keeps the issue it found', async () => {
      const store = open();
      expect(await store.getOperation('update:U-none')).toBeNull();
      const subject = `update:${fresh().update}`;
      const first = await store.claimOperation(subject, `op-${subject}`, NOW);
      expect(first).toMatchObject({ fresh: true, record: { state: 'pending', issueId: null, updatedMs: NOW } });
      await store.updateOperation(first.record.id, { state: 'created', issueId: '10', issueKey: 'KAN-10' }, NOW + 5);
      await store.updateOperation(first.record.id, { state: 'created' }, NOW + 9);
      expect(await store.claimOperation(subject, 'another-id', NOW + 10)).toMatchObject({
        fresh: false,
        record: { id: first.record.id, state: 'created', issueId: '10', issueKey: 'KAN-10', updatedMs: NOW + 9 },
      });
    });
  });

  describe(`${name}: updates and revisions`, () => {
    it('reads back what was written, with the highest revision as the current one', async () => {
      const store = open();
      const u = await withUpdate(store);
      expect(await store.getUpdate(u.update)).toEqual({
        id: u.update,
        approvalId: u.approval,
        summary: 'Brake earlier',
        issueId: `9${u.seq}`,
        issueKey: `KAN-${u.seq}`,
        currentRevision: 1,
        createdMs: NOW,
      });
      expect(await store.insertRevision(revision(u.update, 2, u.seq + 1), base(u.approval))).toBe(true);
      expect((await store.getUpdate(u.update))?.currentRevision).toBe(2);
      expect(await store.getRevision(u.update, 2)).toEqual(revision(u.update, 2, u.seq + 1));
      expect(await store.getRevision(u.update, 3)).toBeNull();
      expect(await store.getUpdate('U-9999')).toBeNull();
    });

    it('lets only one of two saves become the next revision', async () => {
      const store = open();
      const u = await withUpdate(store);
      const both = await Promise.all([
        store.insertRevision(revision(u.update, 2, u.seq + 1), base(u.approval)),
        store.insertRevision(revision(u.update, 2, u.seq + 2), base(u.approval)),
      ]);
      expect(both.sort()).toEqual([false, true]);
    });

    it('lists the builds of one approval with the lineage they were saved with', async () => {
      const store = open();
      const u = await withUpdate(store);
      expect(await store.listBuilds(u.approval)).toEqual([
        { id: `${u.update}-b${u.seq}`, seq: u.seq, lineage: 'main', rxswin: 'RX-1', parameters: { 'aeb.ttc_brake_s': 1.15, 'ivi.theme': 'dark' }, components: { 'aeb-ctrl': '4.1.0' } },
      ]);
      expect((await store.listUpdates()).map((x) => x.id)).toContain(u.update);
    });

    it('replaces a task instead of adding a second one', async () => {
      const store = open();
      const u = await withUpdate(store);
      const task = {
        id: `t-${u.seq}`,
        updateId: u.update,
        caseId: 'stat-mm-40',
        state: 'open' as const,
        issueId: '55',
        issueKey: 'KAN-55',
        target: { revision: 1, buildId: 'b', vehicleVariant: 'v', testPlanRevision: 't', reason: 'why' },
      };
      await store.saveTask(task, NOW);
      await store.saveTask({ ...task, state: 'no-longer-needed', target: { ...task.target, revision: 2 } }, NOW + 1000);
      expect(await store.listTasks(u.update)).toEqual([{ ...task, state: 'no-longer-needed', target: { ...task.target, revision: 2 } }]);
    });
  });

  describe(`${name}: what is behind a Jira issue`, () => {
    it('finds an update by its issue, and a task by the id or the key of its issue', async () => {
      const store = open();
      const u = await withUpdate(store);
      const task: TaskRecord = {
        id: `op-i-${u.seq}`,
        updateId: u.update,
        caseId: 'stat-mm-40',
        state: 'open',
        issueId: `8${u.seq}`,
        issueKey: `RET-${u.seq}`,
        target: { revision: 1, buildId: 'b', vehicleVariant: 'V', testPlanRevision: 'T', reason: 'New value.' },
      };
      await store.saveTask(task, NOW);
      expect(await store.getUpdateByIssue(`9${u.seq}`)).toEqual(await store.getUpdate(u.update));
      expect(await store.getTaskByIssue(task.issueId)).toEqual(task);
      expect(await store.getTaskByIssue(task.issueKey)).toEqual(task);
      expect([await store.getUpdateByIssue('1'), await store.getTaskByIssue('1'), await store.getTaskByIssue(`9${u.seq}`)]).toEqual([null, null, null]);
    });
  });

  describe(`${name}: evidence of an approval`, () => {
    it('keeps runs in order and refuses the same one twice', async () => {
      const store = open();
      const u = await withUpdate(store);
      const [a, b] = [run(`run-b-${u.seq}`, 'x'), run(`run-a-${u.seq}`, 'x')];
      expect(await store.insertRun(u.approval, a, u.seq, NOW)).toBe(true);
      expect(await store.insertRun(u.approval, b, u.seq + 1, NOW)).toBe(true);
      expect(await store.insertRun(u.approval, a, u.seq + 2, NOW)).toBe(false);
      expect(await store.listRuns(u.approval)).toEqual([a, b]);
      expect(await store.listRuns(fresh().approval)).toEqual([]);
    });

    it('keeps the first resolution of a run, and text with quotes and dashes', async () => {
      const store = open();
      const u = await withUpdate(store);
      const r = resolution(`run-${u.seq}`);
      expect(await store.insertResolution(u.approval, r, 1)).toBe(true);
      expect(await store.insertResolution(u.approval, { ...r, kind: 'accepted-explanation' }, 2)).toBe(false);
      expect(await store.listResolutions(u.approval)).toEqual([r]);
      expect(await store.listResolutions(SAMPLE)).not.toContainEqual(r);
    });

    it('keeps assumptions and ends each one once', async () => {
      const store = open();
      const { approval, seq } = fresh();
      const a = assumption(`EQ-${seq}`);
      expect(await store.insertAssumption(approval, a, NOW)).toBe(true);
      expect(await store.insertAssumption(approval, a, NOW)).toBe(false);
      expect(await store.listAssumptions(approval)).toEqual([a]);
      const w = { assumptionId: a.id, reason: 'Another tyre.', reviewer: 'account:1', date: '2026-12-19' };
      expect(await store.insertWithdrawal(approval, w)).toBe(true);
      expect(await store.insertWithdrawal(approval, { ...w, reason: 'Again.' })).toBe(false);
      expect(await store.listWithdrawals(approval)).toEqual([w]);
    });

    it('keeps a statement about a version beside the assumptions, and ends it the same way', async () => {
      const store = open();
      const { approval, seq } = fresh();
      const statement = { kind: 'same-braking', id: `VS-${seq}`, component: 'aeb-ctrl', from: '4.1.0', to: '4.1.1', basis: 'Release note “RN-7”.', reviewer: 'account:1', byAccount: true, approvedAt: '2026-12-19' } as const;
      expect(await store.insertAssumption(approval, statement, NOW)).toBe(true);
      expect(await store.insertAssumption(approval, statement, NOW)).toBe(false);
      expect(await store.listAssumptions(approval)).toEqual([statement]);
      expect(await store.insertWithdrawal(approval, { assumptionId: statement.id, reason: 'r', reviewer: 'account:1', date: '2026-12-20' })).toBe(true);
    });

    it('stores an approval once and reads its catalog back unchanged', async () => {
      const store = open();
      const { approval } = fresh();
      const stored = { id: approval, name: 'Sample “van”', issueId: '1', issueKey: 'KAN-1', catalog: SAMPLE_CATALOG, createdBy: 'account:1', createdMs: NOW };
      expect(await store.insertApproval(stored)).toBe(true);
      expect(await store.insertApproval({ ...stored, name: 'Other' })).toBe(false);
      expect(await store.getApproval(approval)).toEqual(stored);
      const { catalog: _catalog, ...listed } = stored;
      expect(await store.listApprovals()).toContainEqual(listed);
      expect(await store.getApproval('A-9999')).toBeNull();
    });
  });

  describe(`${name}: assessments`, () => {
    it('saves a record only for the inputs it was made from', async () => {
      const store = open();
      const u = await withUpdate(store);
      await store.insertRun(u.approval, run(`run-r-${u.seq}`, 'x'), 1, NOW);
      await store.insertAssumption(u.approval, assumption(`EQ-${u.seq}`), NOW);
      const good = record(u.update, { revision: 1, evidence: 1 });
      expect(await store.insertRecord(record(u.update, { revision: 2, evidence: 1 }), u.approval, 1)).toBe(false);
      expect(await store.insertRecord(record(u.update, { revision: 1, evidence: 0 }), u.approval, 1)).toBe(false);
      expect(await store.insertRecord(good, u.approval, 0)).toBe(false);
      expect(await store.insertRecord(good, u.approval, 1)).toBe(true);
      expect(await store.insertRecord(good, u.approval, 1)).toBe(false);
      expect(await store.listRecords(u.update)).toEqual([good]);
    });

    it('gives the newest assessment of each update of an approval', async () => {
      const store = open();
      const [u, other] = [await withUpdate(store), await withUpdate(store)];
      for (const i of [9, 10]) await store.insertRecord(record(u.update, { revision: 1, evidence: 0 }, `${u.update}-A${i}`), u.approval, 0);
      await store.insertRecord(record(other.update, { revision: 1, evidence: 0 }), other.approval, 0);
      expect((await store.listLatestRecords(u.approval)).map((r) => r.id)).toEqual([`${u.update}-A10`]);
      expect(await store.listLatestRecords('A-none')).toEqual([]);
    });

    it('gives only those with an authority status when one is asked for, and looks at the newest alone', async () => {
      const store = open();
      const u = await withUpdate(store);
      const other = await withUpdate(store, u.approval);
      const save = async (id: string, updateId: string, authorityStatus: AssessmentRecord['answers']['authorityStatus']) => {
        const r = record(updateId, { revision: 1, evidence: 0 }, id);
        expect(await store.insertRecord({ ...r, answers: { ...r.answers, authorityStatus } }, u.approval, 0)).toBe(true);
      };
      await save(`${u.update}-A1`, u.update, 'notified-pending');
      await save(`${u.update}-A2`, u.update, 'extension-granted');
      await save(`${other.update}-A1`, other.update, 'extension-granted');
      await save(`${other.update}-A2`, other.update, 'refused');
      expect((await store.listLatestRecords(u.approval, 'extension-granted')).map((r) => r.id)).toEqual([`${u.update}-A2`]);
      expect(await store.listLatestRecords(u.approval)).toHaveLength(2);
    });

    it('gives the newest also when all of them together are more than one query may return', async () => {
      const store = open();
      const u = await withUpdate(store);
      const purpose = 'x'.repeat(100_000);
      for (let i = 1; i <= 45; i++) {
        const r = record(u.update, { revision: 1, evidence: 0 }, `${u.update}-A${i}`);
        await store.insertRecord({ ...r, snapshot: { ...r.snapshot, update: { purpose } } as unknown as AssessmentRecord['snapshot'] }, u.approval, 0);
      }
      expect((await store.listLatestRecords(u.approval)).map((r) => r.id)).toEqual([`${u.update}-A45`]);
    }, 20_000);

    it('gives the current revision and the newest assessment of the updates asked for, and of no others', async () => {
      const store = open();
      const [u, other, bare] = [await withUpdate(store), await withUpdate(store), await withUpdate(store)];
      await store.insertRevision(revision(u.update, 2, 9000 + u.seq), base(u.approval));
      for (const i of [1, 2]) await store.insertRecord(record(u.update, { revision: 2, evidence: 0 }, `${u.update}-A${i}`), u.approval, 0);
      await store.insertRecord(record(other.update, { revision: 1, evidence: 0 }), other.approval, 0);
      expect((await store.listLatestRecordsOf([u.update, bare.update])).map((r) => r.id)).toEqual([`${u.update}-A2`]);
      const current = await store.listCurrentRevisions([bare.update, u.update, 'U-none']);
      expect(current.map((r) => [r.updateId, r.revision]).sort()).toEqual([[bare.update, 1], [u.update, 2]].sort());
      expect(current.find((r) => r.updateId === u.update)).toEqual(await store.getRevision(u.update, 2));
      expect([await store.listCurrentRevisions([]), await store.listLatestRecordsOf([])]).toEqual([[], []]);
    });

    it('lists them by number, so the tenth comes after the ninth', async () => {
      const store = open();
      const u = await withUpdate(store);
      for (const i of [1, 2, 10, 9]) expect(await store.insertRecord(record(u.update, { revision: 1, evidence: 0 }, `${u.update}-A${i}`), u.approval, 0)).toBe(true);
      expect((await store.listRecords(u.update)).map((r) => r.id.split('-A')[1])).toEqual(['1', '2', '9', '10']);
    });
  });

  describe(`${name}: second signatures`, () => {
    it('keeps the first signature of an assessment, with every word of it', async () => {
      const store = open();
      const u = await withUpdate(store);
      const signature = { recordId: `${u.update}-A1`, updateId: u.update, digest: 'a'.repeat(64), decision: 'objected' as const, note: 'Not “covered”: see run 7 – ü', reviewer: 'acc:2', signedAt: new Date(NOW).toISOString() };
      expect(await store.insertSignature(signature)).toBe(true);
      expect(await store.insertSignature({ ...signature, reviewer: 'acc:3', decision: 'agreed' })).toBe(false);
      expect(await store.listSignatures(u.update)).toEqual([signature]);
      expect(await store.listSignatures('U-none')).toEqual([]);
    });
  });

  describe(`${name}: the accounts it keeps`, () => {
    const everywhere = async (store: Store, who: string) => {
      const u = fresh();
      await store.insertRevision({ ...revision(u.update, 1, u.seq), createdBy: who, createdMs: NOW + 5000 }, base(u.approval));
      await store.insertUpdate({ id: u.update, approvalId: u.approval, summary: 's', issueId: `9${u.seq}`, issueKey: 'K', currentRevision: 1 }, NOW);
      await store.insertApproval({ id: u.approval, name: 'n', issueId: '1', issueKey: 'K', catalog: SAMPLE_CATALOG, createdBy: who, createdMs: NOW + 5000 });
      await store.insertRun(u.approval, run(`run-p-${u.seq}`, 'x'), 1, NOW);
      await store.insertResolution(u.approval, { ...resolution(`run-p-${u.seq}`), reviewer: who, resolvedAt: new Date(NOW + 5000).toISOString() }, 2);
      await store.insertAssumption(u.approval, { ...assumption(`EQ-${u.seq}`), reviewer: who }, NOW + 5000);
      await store.insertWithdrawal(u.approval, { assumptionId: `EQ-${u.seq}`, reason: 'r', reviewer: who, date: '2027-01-01' });
      await store.insertRecord({ ...record(u.update, { revision: 1, evidence: 2 }), reviewer: who, savedAt: new Date(NOW + 5000).toISOString() }, u.approval, 2);
      await store.insertSignature({ recordId: `${u.update}-A1`, updateId: u.update, digest: 'a'.repeat(64), decision: 'agreed', note: '', reviewer: who, signedAt: new Date(NOW + 5000).toISOString() });
      await store.audit({ actor: who, action: 'a', subject: u.update, updateId: u.update }, NOW + 1000);
      return u;
    };

    it('lists each account once, with the oldest time and the last report', async () => {
      const store = open();
      const who = `acc:${fresh().seq}`;
      await everywhere(store, who);
      const found = async () => (await store.listAccounts()).filter((x) => x.accountId === who);
      expect(await found()).toEqual([{ accountId: who, sinceMs: NOW + 1000, reportedMs: null }]);
      await store.markReported([who], NOW + 9000);
      await store.markReported([who], NOW + 10_000);
      expect(await found()).toEqual([{ accountId: who, sinceMs: NOW + 1000, reportedMs: NOW + 10_000 }]);
    });

    it('replaces an account everywhere but in assessments, and leaves others alone', async () => {
      const store = open();
      const [gone, stays] = [`acc:${fresh().seq}`, `acc:${fresh().seq}`];
      const u = await everywhere(store, gone);
      await everywhere(store, stays);
      await store.markReported([gone, stays], NOW);
      await store.replaceAccount(gone, 'closed-account');
      expect((await store.getRevision(u.update, 1))?.createdBy).toBe('closed-account');
      expect((await store.getApproval(u.approval))?.createdBy).toBe('closed-account');
      expect((await store.listResolutions(u.approval))[0]!.reviewer).toBe('closed-account');
      expect((await store.listAssumptions(u.approval))[0]!).toEqual({ ...assumption(`EQ-${u.seq}`), reviewer: 'closed-account' });
      expect((await store.listWithdrawals(u.approval))[0]!.reviewer).toBe('closed-account');
      expect((await store.listSignatures(u.update))[0]!.reviewer).toBe('closed-account');
      expect((await store.listHistory(u.update, u.approval, NOW, 5))[0]!.actor).toBe('closed-account');
      const [kept] = await store.listRecords(u.update);
      expect(kept!.reviewer).toBe(gone);
      const changed = { ...kept!, reviewer: 'closed-account', digest: 'e'.repeat(64), resealed: { on: '2026-12-26', from: kept!.digest } };
      await store.replaceRecord(changed);
      expect(await store.listRecords(u.update)).toEqual([changed]);
      const left = (await store.listAccounts()).map((x) => x.accountId);
      expect(left).not.toContain(gone);
      expect(left).toContain(stays);
    });
  });

  describe(`${name}: history, daily check and clearing`, () => {
    it('reads what concerns an update or its approval, newest first', async () => {
      const store = open();
      const u = await withUpdate(store);
      const entry = (action: string, at: number, about?: string) =>
        store.audit({ actor: 'account:1', action, subject: `s-${u.seq}`, ...(about && { updateId: about }), detail: { n: at } }, NOW + at);
      await entry('before', -60_000, u.update);
      await entry('first', 1000, u.update);
      await entry('approval', 2000, u.approval);
      await entry('someone-else', 3000, 'U-9998');
      await entry('unowned', 4000);
      const read = await store.listHistory(u.update, u.approval, NOW, 10);
      expect(read.map((e) => [e.action, e.atMs - NOW, e.detail])).toEqual([
        ['approval', 2000, { n: 2000 }],
        ['first', 1000, { n: 1000 }],
      ]);
      expect(await store.listHistory(u.update, u.approval, NOW, 1)).toHaveLength(1);
    });

    it('remembers what the daily check saw', async () => {
      const store = open();
      const { update } = fresh();
      expect(await store.getWatch(update)).toBeNull();
      await store.saveWatch({ updateId: update, vector: '1|0|x', states: { a: 'on-hold' } }, NOW);
      await store.saveWatch({ updateId: update, vector: '2|0|x', states: { a: 'carried-forward' } }, NOW);
      expect(await store.getWatch(update)).toEqual({ updateId: update, vector: '2|0|x', states: { a: 'carried-forward' } });
    });

    it('keeps the newest pace of an approval', async () => {
      const store = open();
      const { approval } = fresh();
      expect(await store.getPace(approval)).toBeNull();
      await store.savePace(approval, { runsPerDay: 6, daysAfter: 5 }, NOW);
      await store.savePace(approval, { runsPerDay: 12, daysAfter: 0 }, NOW);
      expect(await store.getPace(approval)).toEqual({ runsPerDay: 12, daysAfter: 0 });
    });

    it('clears one approval and leaves the others alone', async () => {
      const store = open();
      const [mine, other] = [await withUpdate(store), await withUpdate(store)];
      for (const u of [mine, other]) {
        await store.insertApproval({ id: u.approval, name: 'n', issueId: '1', issueKey: 'K', catalog: SAMPLE_CATALOG, createdBy: 'a', createdMs: NOW });
        await store.claimOperation(operationSubject('update', u.approval, u.update), `op-u-${u.seq}`, NOW);
        await store.claimOperation(operationSubject('task', u.approval, `${u.update}:stat-mm-40`), `op-t-${u.seq}`, NOW);
        await store.insertRun(u.approval, run(`run-c-${u.seq}`, 'x'), 1, NOW);
        await store.insertResolution(u.approval, resolution(`run-c-${u.seq}`), 2);
        await store.insertAssumption(u.approval, assumption(`EQ-${u.seq}`), NOW);
        await store.insertRecord(record(u.update, { revision: 1, evidence: 2 }), u.approval, 1);
        await store.insertSignature({ recordId: `${u.update}-A1`, updateId: u.update, digest: 'a'.repeat(64), decision: 'agreed', note: '', reviewer: 'a', signedAt: new Date(NOW).toISOString() });
        await store.saveWatch({ updateId: u.update, vector: 'v', states: {} }, NOW);
        await store.savePace(u.approval, { runsPerDay: 6, daysAfter: 5 }, NOW);
      }
      await store.clear(mine.approval);
      const left = async (u: typeof mine) => [
        await store.getUpdate(u.update),
        await store.getApproval(u.approval),
        await store.getWatch(u.update),
        await store.getPace(u.approval),
        ...(await store.listRuns(u.approval)),
        ...(await store.listResolutions(u.approval)),
        ...(await store.listAssumptions(u.approval)),
        ...(await store.listBuilds(u.approval)),
        ...(await store.listRecords(u.update)),
        ...(await store.listSignatures(u.update)),
      ].filter((x) => x !== null).length;
      expect(await left(mine)).toBe(0);
      expect(await left(other)).toBe(10);
      const again = (u: typeof mine) => store.claimOperation(operationSubject('update', u.approval, u.update), `op-again-${u.seq}`, NOW);
      expect((await again(mine)).fresh).toBe(true);
      expect((await again(other)).fresh).toBe(false);
    });
  });
}
