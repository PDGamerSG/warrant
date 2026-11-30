// Loads the sample: one Jira issue per sample update, plus its stored revisions.
// Safe to run again; Retry finishes a partial load without duplicate issues.

import { applyChange } from '../engine/revision';
import { createIssueOnce, type CreateOnceDeps } from '../jira/create-once';
import { updateIssueBody } from '../jira/issues';
import type { IssuePlan } from '../jira/preflight';
import { SAMPLE_APPROVAL, SAMPLE_BUILDS, SAMPLE_PARAMETERS, SAMPLE_UPDATES } from './aeb-sample';

export interface LoaderDeps extends CreateOnceDeps {
  actor: string;
}

export type LoadOutcome =
  | { updateId: string; state: 'loaded' | 'already-loaded'; issueKey: string }
  | { updateId: string; state: 'pending-resolution' };

function changeLines(updateId: string): string[] {
  const update = SAMPLE_UPDATES.find((u) => u.id === updateId);
  const from = SAMPLE_BUILDS.find((b) => b.id === update?.fromBuildId);
  if (!update || !from) return [];
  const unit = (key: string) => SAMPLE_PARAMETERS.find((p) => p.key === key)?.unit ?? '';
  const withUnit = (v: unknown, u: string) => (u ? `${String(v)} ${u}` : String(v));
  return [
    ...Object.entries(update.change.parameters).map(
      ([k, v]) => `${k} ${withUnit(from.parameters[k], unit(k))} to ${withUnit(v, unit(k))}`,
    ),
    ...Object.entries(update.change.components).map(([k, v]) => `${k} ${from.components[k] ?? 'new'} to ${v}`),
  ];
}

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
          changes: changeLines(update.id),
        }),
    });
    if (created.state === 'pending-resolution') {
      outcomes.push({ updateId: update.id, state: 'pending-resolution' });
      continue;
    }

    const from = SAMPLE_BUILDS.find((b) => b.id === update.fromBuildId);
    if (!from) throw new Error(`Unknown build ${update.fromBuildId}`);
    const changes = [...(update.history ?? []), update.change];
    for (const [index, change] of changes.entries()) {
      const revision = index + 1;
      if (await deps.store.getRevision(update.id, revision)) continue;
      const seq = 1000 + (await deps.store.nextSeq('build'));
      const build = applyChange(from, change, `${update.id}-b${seq}`, seq);
      await deps.store.insertRevision({
        updateId: update.id,
        revision,
        buildId: build.id,
        buildSeq: seq,
        parameters: build.parameters,
        components: build.components,
        createdBy: deps.actor,
        createdMs: deps.nowMs(),
      });
    }
    await deps.store.insertUpdate(
      { id: update.id, issueId: created.issue.id, issueKey: created.issue.key, currentRevision: changes.length },
      deps.nowMs(),
    );
    await deps.store.audit(
      { actor: deps.actor, action: 'sample-update-loaded', subject: update.id, detail: { issueKey: created.issue.key } },
      deps.nowMs(),
    );
    outcomes.push({ updateId: update.id, state: 'loaded', issueKey: created.issue.key });
  }
  return outcomes;
}
