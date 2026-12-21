// What a named engineer says about a new version of a braking component: that nothing else in
// braking changed. Append-only, like assumptions, and withdrawn the same way. The rule is in
// src/engine/versions.ts.

import { influencesGroup } from '../engine/evaluate';
import { REGULATIONS } from '../engine/regulation';
import type { VersionStatement } from '../engine/types';
import { isInForce, statementsBetween } from '../engine/versions';
import { approvalEditor, type AccessDeps } from '../updates/access';
import type { AssumptionOutcome } from './assumptions';
import { allStatements, today, type Catalog } from './catalog';
import { loadStoredEvidence } from './load';
import { VERSION } from './setup';

const FIRST = 100;

export async function addStatement(
  deps: AccessDeps & { actor: string; nowMs: () => number },
  catalog: Catalog,
  asked: { component?: unknown; to?: unknown; basis?: unknown },
): Promise<AssumptionOutcome> {
  const { store } = deps;
  const { approval, baseline } = catalog;
  const words = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const component = catalog.components.find((c) => c.key === asked.component);
  const from = component && baseline.components[component.key];
  if (!component || !from || !REGULATIONS[approval.regulation].groups.some((g) => influencesGroup(component.influences, g))) {
    return { ok: false, error: 'Choose a component that affects braking tests.' };
  }
  const to = words(asked.to, 60);
  if (!VERSION.test(to)) return { ok: false, error: 'Give the new version, such as 4.1.1, without spaces.' };
  if (to === from) return { ok: false, error: `${component.label} ${from} is the approved version.` };
  const basis = words(asked.basis, 1000);
  if (basis.length < 10) return { ok: false, error: 'Say what the statement rests on, such as a release note or a comparison of the code.' };
  const editor = await approvalEditor(deps, approval.id);
  if (!editor.ok) return editor;

  const now = today(deps.nowMs());
  const inForce = allStatements(await loadStoredEvidence(store, approval.id)).filter((s) => isInForce(s, now));
  if (statementsBetween(inForce, component.key, from, to)) return { ok: false, error: 'Someone has stated this already.' };

  const id = `VS-${FIRST + (await store.nextSeq('statement'))}`;
  const statement: VersionStatement = { kind: 'same-braking', id, component: component.key, from, to, basis, reviewer: deps.actor, byAccount: true, approvedAt: now };
  await store.insertAssumption(approval.id, statement, deps.nowMs());
  await store.audit({ actor: deps.actor, action: 'version-stated', subject: id, updateId: approval.id, detail: { component: component.key, from, to } }, deps.nowMs());
  return { ok: true, id };
}
