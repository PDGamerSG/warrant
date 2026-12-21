// Loads the sample: one Jira issue per sample update, plus its stored revisions.
// Safe to run again; Retry finishes a partial load without duplicate issues.

import { applyChange } from '../engine/revision';
import { createIssueOnce, type CreateOnceDeps } from '../jira/create-once';
import { updateIssueBody } from '../jira/issues';
import type { IssuePlan } from '../jira/preflight';
import { changeLines } from '../updates/describe';
import { revisionBase } from '../approvals/load';
import { BASELINE, SAMPLE_APPROVAL, SAMPLE_CATALOG, SAMPLE_UPDATES } from './aeb-sample';

export interface LoaderDeps extends CreateOnceDeps {
  actor: string;
}

export type LoadOutcome =
  | { updateId: string; state: 'loaded' | 'already-loaded'; issueKey: string }
  | { updateId: string; state: 'pending-resolution' };

export async function loadSample(deps: LoaderDeps, plan: IssuePlan): Promise<LoadOutcome[]> {
  const outcomes: LoadOutcome[] = [];
  for (const update of SAMPLE_UPDATES) {
    const existing = await deps.store.getUpdate(update.id);
    if (existing) {
      outcomes.push({ updateId: update.id, state: 'already-loaded', issueKey: existing.issueKey });
      continue;
    }

    const created = await createIssueOnce(deps, {
      subject: `update:${update.id}`,
      projectId: plan.projectId,
      body: () =>
        updateIssueBody(plan, {
          updateId: update.id,
          summary: update.summary,
          approvalName: SAMPLE_APPROVAL.name,
          regulation: SAMPLE_APPROVAL.regulation,
          changes: changeLines(SAMPLE_CATALOG, update.change),
          sample: true,
        }),
    });
    if (created.state === 'pending-resolution') {
      outcomes.push({ updateId: update.id, state: 'pending-resolution' });
      continue;
    }

    const changes = [...(update.history ?? []), update.change];
    for (const [index, change] of changes.entries()) {
      const revision = index + 1;
      if (await deps.store.getRevision(update.id, revision)) continue;
      const seq = 1000 + (await deps.store.nextSeq('build'));
      const build = applyChange(BASELINE, change, `${update.id}-b${seq}`, seq);
      await deps.store.insertRevision(
        {
          updateId: update.id,
          revision,
          fromBuildId: BASELINE.id,
          buildId: build.id,
          buildSeq: seq,
          parameters: build.parameters,
          components: build.components,
          createdBy: deps.actor,
          createdMs: deps.nowMs(),
        },
        revisionBase(SAMPLE_CATALOG),
      );
    }
    await deps.store.insertUpdate(
      {
        id: update.id,
        approvalId: SAMPLE_APPROVAL.id,
        summary: update.summary,
        issueId: created.issue.id,
        issueKey: created.issue.key,
        currentRevision: changes.length,
      },
      deps.nowMs(),
    );
    await deps.store.audit(
      { actor: deps.actor, action: 'sample-update-loaded', subject: update.id, updateId: update.id, detail: { issueKey: created.issue.key } },
      deps.nowMs(),
    );
    outcomes.push({ updateId: update.id, state: 'loaded', issueKey: created.issue.key });
  }
  return outcomes;
}
