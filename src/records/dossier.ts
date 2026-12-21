// What a Technical Service needs to see when an update is presented to it: what changed,
// which earlier tests it rests on, on whose assumption, what failed, and what Warrant did
// not decide. Built from a saved assessment, so it says the same as the record. This file
// decides the content; pdf.ts only lays it out.

import type { Catalog } from '../approvals/catalog';
import { SAMPLE_APPROVAL_ID } from '../approvals/subjects';
import { influencesGroup } from '../engine/evaluate';
import { ALL_GROUPS, GROUP_LABEL, REGULATIONS, caseLabel, groupOfCase } from '../engine/regulation';
import type { Assumption, Build, ComponentDef } from '../engine/types';
import { affectsWhat } from '../view/approval-view';
import { withUnit } from '../view/format';
import { notDecided } from '../view/not-decided';
import { STATE_LABEL } from '../view/update-view';
import { AUTHORITY_LABEL, CHECK_LABEL } from './record-labels';
import type { AssessmentRecord, OutsideCheck, Signature, SnapshotCase } from './types';

export type DossierBlock =
  | { kind: 'title'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'text'; text: string; strong?: boolean }
  | { kind: 'table'; head: string[]; /** Shares of the page width. */ widths: number[]; rows: string[][] }
  | { kind: 'signatures'; lines: string[] };

export interface Dossier {
  fileName: string;
  /** Stands on every page. */
  footer: string;
  blocks: DossierBlock[];
}

export interface DossierInput {
  record: AssessmentRecord;
  catalog: Catalog;
  issueKey: string;
  summary: string;
  /** Every assumption of the approval, for the name behind an account id. */
  assumptions: readonly Assumption[];
  /** What a second person said, once someone has. */
  signature?: Signature | undefined;
}

const runs = (n: number) => `${n} ${n === 1 ? 'run' : 'runs'}`;

function reliesOn(c: SnapshotCase): string {
  const cited = c.cited.map((e) => `${e.ref} (${e.date})`).join(', ');
  if (c.assumption) return `${cited}. Accepted under assumption ${c.assumption.id}.`;
  return cited || '-';
}

const checksTable = (checks: readonly OutsideCheck[]): DossierBlock => ({
  kind: 'table',
  head: ['Check', 'Answer', 'Document'],
  widths: [0.34, 0.18, 0.48],
  rows: checks.map((c) => [c.title, CHECK_LABEL[c.status], c.reference || '-']),
});

export function toDossier({ record, catalog, issueKey, summary, assumptions, signature }: DossierInput): Dossier {
  const { snapshot, answers } = record;
  const { approval, update } = snapshot;
  const cases = new Map(catalog.approval.cases.map((c) => [c.id, c]));
  const name = (id: string) => (cases.has(id) ? caseLabel(cases.get(id)!) : id);
  const item = (key: string) => [...catalog.parameters, ...catalog.components].find((d) => d.key === key);
  const unit = (key: string) => catalog.parameters.find((p) => p.key === key)?.unit;

  const counted = snapshot.cases.filter((c) => c.state.startsWith('carried-forward'));
  const open = snapshot.cases.filter((c) => !c.state.startsWith('carried-forward'));
  const needed = open.reduce((n, c) => n + c.runsNeeded, 0);
  const used = new Map(snapshot.cases.flatMap((c) => (c.assumption ? [[c.assumption.id, c.assumption] as const] : [])));
  const failures = snapshot.cases.flatMap((c) => c.failures.map((f) => ({ ...f, caseId: c.caseId })));
  // One failed run can count for a test only once here, however many tests look at it.
  const failed = [...new Map(failures.map((f) => [f.id, f])).values()];
  const asBuild = (id: string, c: { parameters: Build['parameters']; components: Build['components'] }): Build => ({ ...catalog.baseline, id, ...c });
  const questions = notDecided(catalog, asBuild(update.fromBuildId, update.before), asBuild(update.toBuildId, update.after));

  const by = (id: string, reviewer: string) => (assumptions.find((a) => a.id === id)?.byAccount ? 'a reviewer named in Warrant' : reviewer);
  const declared = update.changes.flatMap((c) => {
    const def = item(c.key);
    return def?.declaration ? [`${def.label}: declared by ${def.declaration.by} on ${def.declaration.date}. ${def.declaration.basis}`] : [];
  });

  const stated = (snapshot.statements ?? []).map(
    (s) => `${item(s.component)?.label ?? s.component} ${s.from} to ${s.to}: ${s.byAccount ? 'a reviewer named in Warrant' : s.reviewer} stated on ${s.approvedAt} that nothing else in braking changed (${s.id}). ${s.basis}`,
  );

  // Every value and component, not only the changed ones: the tests were driven with all of them.
  const { groups } = REGULATIONS[approval.regulation];
  const matters = (d: Pick<ComponentDef, 'influences'>) => groups.some((g) => influencesGroup(d.influences, g));
  const software = [
    ...catalog.parameters.map((def) => ({ def, was: withUnit(update.before.parameters[def.key], def.unit), is: withUnit(update.after.parameters[def.key], def.unit) })),
    ...catalog.components.map((def) => ({ def, was: update.before.components[def.key] ?? '-', is: update.after.components[def.key] ?? '-' })),
  ];
  const aside = software.filter(({ def }) => !matters(def)).map(({ def }) => `${def.label}${def.declaration ? ` (${def.declaration.by}, ${def.declaration.date})` : ''}`);

  let section = 0;
  const heading = (text: string): DossierBlock => ({ kind: 'heading', text: `${(section += 1)}. ${text}` });

  const blocks: DossierBlock[] = [
    { kind: 'title', text: `Evidence dossier for software update ${record.updateId}` },
    { kind: 'text', text: summary, strong: true },
    {
      kind: 'text',
      text: `Prepared by the manufacturer for its Technical Service from assessment ${record.id}, revision ${record.revision}, saved ${record.savedAt.slice(0, 16).replace('T', ' ')} UTC. Jira work item ${issueKey}. This is not a test report and not an approval.`,
    },
    ...(catalog.approval.id === SAMPLE_APPROVAL_ID ? [{ kind: 'text', strong: true, text: 'Sample data: the approval and every test result in this dossier are fictional.' } as const] : []),

    heading('The approval'),
    {
      kind: 'table',
      head: ['', ''],
      widths: [0.32, 0.68],
      rows: [
        ['Regulation', `${approval.regulation}, ${approval.series} series, Supplement ${approval.supplement} (${approval.sourceRef})`],
        ...(catalog.approval.approvalNumber ? [['Approval number', catalog.approval.approvalNumber]] : []),
        ['Approval in Warrant', catalog.approval.name],
        ['Vehicle', approval.vehicleVariant],
        ['Test plan', approval.testPlanRevision],
        ['RXSWIN before and after', `${approval.rxswin} / ${answers.rxswinAfter}`],
        ['Software before and after', `${update.fromBuildId} / ${update.toBuildId}`],
        ...(answers.integrityReference ? [['Integrity data of the new software', answers.integrityReference]] : []),
      ],
    },

    heading('What changes'),
    {
      kind: 'table',
      head: ['Value or component', 'Approved', 'New'],
      widths: [0.5, 0.25, 0.25],
      rows: update.changes.map((c) => [`${item(c.key)?.label ?? c.key} (${c.key})`, withUnit(c.from, unit(c.key)), withUnit(c.to, unit(c.key))]),
    },
    ...[...declared, ...stated].map((text): DossierBlock => ({ kind: 'text', text })),
    { kind: 'text', text: `Reason given: ${answers.rationale}` },

    heading('Hardware and software that influence braking'),
    { kind: 'text', text: `What the approval runs were driven with, and what the new software has. The UN's Consolidated Resolution R.E.3 (Annex 7, paragraph 3) describes such a list for test reports.` },
    {
      kind: 'table',
      head: ['Value or component', 'Approval runs', 'New software', 'Matters to'],
      widths: [0.36, 0.16, 0.2, 0.28],
      rows: software.filter(({ def }) => matters(def)).map(({ def, was, is }) => [def.label, was, is === was ? 'the same' : is, affectsWhat(groups, def)]),
    },
    ...(aside.length > 0 ? [{ kind: 'text', text: `Declared to influence no braking test: ${aside.join('; ')}.` } as const] : []),

    heading('The answer'),
    {
      kind: 'text',
      strong: true,
      text: `${counted.length} of ${snapshot.cases.length} tests still count. ${needed > 0 ? `${runs(needed)} still to drive.` : open.length > 0 ? 'No run is missing, but some tests are open.' : 'No test has to be driven again on this evidence.'}`,
    },
    {
      kind: 'text',
      text: `The manufacturer says that the change ${answers.affectsType === 'yes' ? 'affects' : 'does not affect'} the approved type and that approval is ${answers.approvalSought === 'yes' ? 'sought' : 'not sought'}. Authority: ${AUTHORITY_LABEL[answers.authorityStatus]}${answers.authorityReference ? ` (${answers.authorityReference})` : ''}. Whether more tests are needed is for the authority to decide (${approval.regulation} 7.1.2).`,
    },

    heading('Every test and what it rests on'),
    ...ALL_GROUPS.flatMap((group): DossierBlock[] => {
      const of = snapshot.cases.filter((c) => cases.has(c.caseId) && groupOfCase(cases.get(c.caseId)!) === group);
      return of.length === 0
        ? []
        : [
            { kind: 'text', strong: true, text: `${GROUP_LABEL[group][0]!.toUpperCase()}${GROUP_LABEL[group].slice(1)} tests` },
            {
              kind: 'table',
              head: ['Test', 'State', 'Lab reports'],
              widths: [0.36, 0.22, 0.42],
              rows: of.map((c) => [name(c.caseId), `${STATE_LABEL[c.state]}${c.runsNeeded > 0 ? ` (${runs(c.runsNeeded)})` : ''}`, reliesOn(c)]),
            },
          ];
    }),
  ];

  if (used.size > 0) {
    blocks.push(
      heading('Assumptions it rests on'),
      {
        kind: 'table',
        head: ['Assumption', 'Says that results do not change', 'Basis'],
        widths: [0.2, 0.32, 0.48],
        rows: [...used.values()].map((a) => [
          `${a.id}, accepted ${a.approvedAt} by ${by(a.id, a.reviewer)}`,
          `while ${(item(a.parameter)?.label ?? a.parameter).toLowerCase()} stays from ${a.lo} to ${withUnit(a.hi, unit(a.parameter))}. Used for ${snapshot.cases.filter((c) => c.assumption?.id === a.id).length} tests.`,
          a.basis,
        ]),
      },
    );
  }
  blocks.push(heading('Failed runs'));
  blocks.push(
    failed.length === 0
      ? { kind: 'text', text: 'None among the runs that count for this software.' }
      : {
          kind: 'table',
          head: ['Run', 'Test', 'Cause'],
          widths: [0.22, 0.3, 0.48],
          rows: failed.map((f) => [
            f.ref,
            name(f.caseId),
            f.resolution
              ? `${f.resolution.kind === 'setup-fault' ? 'Fault in the test setup' : 'Other cause'}, ${f.resolution.technicalServiceRef}. ${f.resolution.note}`
              : 'Not documented yet.',
          ]),
        },
  );
  blocks.push(
    heading('Not decided by this assessment'),
    ...questions.map((q): DossierBlock => ({ kind: 'text', text: `${q.title}: ${q.why}` })),
    ...(answers.checks ? [checksTable(answers.checks)] : []),
    { kind: 'text', text: `Looked at separately, in the manufacturer's words: ${answers.otherSystems}` },
    {
      kind: 'text',
      text: signature
        ? `A second person signed this assessment in Warrant on ${signature.signedAt.slice(0, 10)} and ${signature.decision === 'agreed' ? 'agrees with it' : 'objects to it'}.${signature.note ? ` Remark: ${signature.note}` : ''}`
        : 'No second person has signed this assessment in Warrant yet.',
    },
    { kind: 'signatures', lines: ['Prepared by', 'Reviewed by a second person'] },
  );

  return { fileName: `${record.id}-dossier.pdf`, footer: `${record.id} · SHA-256 ${record.digest}`, blocks };
}
