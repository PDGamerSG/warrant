import React, { useState } from 'react';
import {
  Button,
  Checkbox,
  CheckboxGroup,
  Heading,
  HelperMessage,
  Inline,
  Label,
  List,
  ListItem,
  RadioGroup,
  SectionMessage,
  Stack,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import { SOFTWARE_COLUMNS, type ApprovalCheck, type ApprovalDraft } from '../approvals/setup';
import type { TestGroup, VehicleCategory } from '../engine/types';
import { casesFor, groupOfCase, regulationOf } from '../engine/regulation';
import { RUN_COLUMNS } from '../evidence/run-row';
import { LabTable } from './LabTable';
import { api, failed, message } from './api';

const EMPTY: ApprovalDraft = {
  name: '',
  approvalNumber: '',
  category: 'M1',
  maxSpeed: '',
  runningOrder: false,
  groups: ['car', 'pedestrian', 'bicycle'],
  vehicleVariant: '',
  testPlanRevision: '',
  rxswin: '',
  build: '',
  software: '',
  runs: '',
};
const SHOWN = 15;

const VEHICLES: Array<{ label: string; value: VehicleCategory }> = [
  { label: 'Passenger car (M1)', value: 'M1' },
  { label: 'Van up to 3.5 t (N1)', value: 'N1' },
  { label: 'Truck or bus over 8 t (N3, N2, M3)', value: 'heavy' },
  { label: 'Truck or bus up to 8 t, air brakes (N2, M2, M3)', value: 'light-other' },
  { label: 'Truck or bus up to 8 t, hydraulic brakes (N2, M2, M3)', value: 'light-hydraulic' },
  { label: 'Truck or bus up to 8 t, derived from a car or van (N2, M2, M3)', value: 'light-derived' },
];
const GROUPS: Record<TestGroup, string> = { car: 'Car-to-car', pedestrian: 'Pedestrian', bicycle: 'Bicycle' };

type TextKey = 'name' | 'approvalNumber' | 'vehicleVariant' | 'testPlanRevision' | 'rxswin' | 'build';
const FIELDS: Array<[key: TextKey, label: string, help: string]> = [
  ['name', 'Name', 'How your team calls it.'],
  ['approvalNumber', 'Approval number (optional)', 'Leave it out if it should not be stored here.'],
  ['vehicleVariant', 'Vehicle variant', 'Exactly as the test runs name it.'],
  ['testPlanRevision', 'Test-plan revision', 'Exactly as the test runs name it.'],
  ['rxswin', 'RXSWIN', 'The software number of the approval, or "none".'],
  ['build', 'Approved software', 'Its build name, as the test runs give it in the build column.'],
];

/** Your own approval, from the tables a validation team already has. */
export function SetUpApproval({
  spaceId,
  onCancel,
  onCreated,
}: {
  spaceId: string | null;
  onCancel: () => void;
  onCreated: (approvalId: string, issueKey: string) => void;
}) {
  const [draft, setDraft] = useState<ApprovalDraft>(EMPTY);
  const [check, setCheck] = useState<ApprovalCheck | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState<'example' | 'check' | 'create' | null>(null);

  const set = (patch: Partial<ApprovalDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setCheck(null);
  };
  const during = async (what: 'example' | 'check' | 'create', work: () => Promise<void>) => {
    setBusy(what);
    setErrors([]);
    try {
      await work();
    } catch (e) {
      setErrors([message(e)]);
    } finally {
      setBusy(null);
    }
  };

  const fill = (vehicle: 'van' | 'truck') =>
    during('example', async () => {
      setDraft({ ...EMPTY, ...(await api.getExampleApproval(vehicle)).draft });
      setCheck(null);
    });
  const regulation = regulationOf(draft.category);
  const heavy = regulation.name === 'UN R131';
  const cases = casesFor(draft.category, regulation.groups, { maxSpeed: Number(draft.maxSpeed) || undefined, runningOrder: draft.runningOrder });
  const run = () =>
    during('check', async () => {
      const r = await api.checkApproval(draft);
      if (failed(r)) setErrors([r.error]);
      else if (r.ok) setCheck(r.check);
      else setErrors(r.errors);
    });
  const create = () =>
    during('create', async () => {
      const r = await api.createApproval(draft, pending, spaceId);
      if (failed(r)) setErrors([r.error]);
      else if (r.ok) onCreated(r.approvalId, r.issueKey);
      else {
        setErrors(r.errors);
        setPending(r.pending ?? null);
      }
    });

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="medium">Set up your own approval</Heading>
        <Text>
          Warrant needs the software the approval was granted for and the runs driven with it. Both are tables you can copy
          from a spreadsheet. Nothing is stored before you press Create, and a stored approval cannot be edited.
        </Text>
      </Stack>
      <Inline space="space.100">
        <Button onClick={() => void fill('van')} isDisabled={busy !== null}>
          {busy === 'example' ? 'Filling in…' : 'Fill in an example van'}
        </Button>
        <Button onClick={() => void fill('truck')} isDisabled={busy !== null}>
          Fill in an example truck
        </Button>
        <Button appearance="subtle" onClick={onCancel} isDisabled={busy !== null}>
          Cancel
        </Button>
      </Inline>

      <Stack space="space.100">
        <Heading size="small">1. The approval</Heading>
        {FIELDS.map(([key, label, help]) => (
          <Stack key={key} space="space.050">
            <Label labelFor={`approval-${key}`}>{label}</Label>
            <Textfield id={`approval-${key}`} name={key} value={draft[key]} onChange={(e) => set({ [key]: String(e.target.value ?? '') })} />
            <HelperMessage>{help}</HelperMessage>
          </Stack>
        ))}
        <Label id="approval-category" labelFor="approval-category">
          Vehicle
        </Label>
        <RadioGroup
          aria-labelledby="approval-category"
          name="category"
          options={VEHICLES}
          value={draft.category}
          onChange={(e) => set({ category: e.target.value as VehicleCategory })}
        />
        <Text>
          {heavy
            ? 'Assessed against UN R131, 02 series, the regulation for trucks and buses.'
            : 'Assessed against UN R152, 02 series, the regulation for cars and vans.'}
        </Text>
        {heavy && (
          <Stack space="space.100">
            <Stack space="space.050">
              <Label labelFor="approval-max-speed">Highest speed of the vehicle, km/h</Label>
              <Textfield id="approval-max-speed" name="maxSpeed" type="number" width="small" value={draft.maxSpeed ?? ''} onChange={(e) => set({ maxSpeed: String(e.target.value ?? '') })} />
              <HelperMessage>The tests end there. A truck with a speed limiter goes about 89 km/h.</HelperMessage>
            </Stack>
            <Checkbox
              name="runningOrder"
              label="The Technical Service also tested with the driver only (6.2.1 b)"
              isChecked={draft.runningOrder === true}
              onChange={(e) => set({ runningOrder: e.target.checked === true })}
            />
          </Stack>
        )}
        <Label id="approval-groups" labelFor="approval-groups">
          Tests in the approval
        </Label>
        <CheckboxGroup
          name="groups"
          options={regulation.groups.map((g) => {
            const of = cases.filter((c) => groupOfCase(c) === g);
            return { label: `${GROUPS[g]}: ${of.length} tests (${regulation.short} ${[...new Set(of.map((c) => c.paragraphs[2]))].join(', ')})`, value: g };
          })}
          value={draft.groups}
          onChange={(v: string[]) => set({ groups: v as TestGroup[] })}
        />
      </Stack>

      <Stack space="space.050">
        <Heading size="small">2. The approved software</Heading>
        <Text>
          One row per calibration value or component. In the column affects, write yes, no, or the tests it affects, such as
          pedestrian; bicycle. Anything less than yes needs declared_by, declared_on and basis. A value that can be tried needs
          lowest and highest. In also_serves, name other regulations the item serves, such as R79; R13-H. In measured_as, write
          brake_start or warning for a time that the lab also measures, so that Warrant can ask when a run was driven on other software.
        </Text>
        <Text>Columns: {SOFTWARE_COLUMNS.join(', ')}</Text>
        <Label labelFor="approval-software">Software values</Label>
        <TextArea id="approval-software" name="software" isMonospaced minimumRows={6} maxLength={60000} value={draft.software} onChange={(e) => set({ software: e.target.value })} />
      </Stack>

      <Stack space="space.050">
        <Heading size="small">3. The approval runs</Heading>
        <Text>One row per run, two for each test, up to 100. A failed run belongs here too.</Text>
        <Text>Columns: {RUN_COLUMNS.join(', ')}</Text>
        <Label labelFor="approval-runs">Test runs</Label>
        <TextArea id="approval-runs" name="runs" isMonospaced minimumRows={8} maxLength={200000} value={draft.runs} onChange={(e) => set({ runs: e.target.value })} />
        <LabTable
          text={draft.runs}
          cases={cases.filter((c) => draft.groups.includes(groupOfCase(c)))}
          known={{ build: draft.build, variant: draft.vehicleVariant, test_plan: draft.testPlanRevision }}
          onConverted={(runs) => set({ runs })}
        />
      </Stack>

      {errors.length > 0 && (
        <SectionMessage appearance={pending ? 'warning' : 'error'} title={pending ? 'Waiting for Jira' : `${errors.length === 1 ? 'One thing' : `${errors.length} things`} to correct`}>
          <List type="unordered">
            {errors.slice(0, SHOWN).map((e) => (
              <ListItem key={e}>{e}</ListItem>
            ))}
          </List>
          {errors.length > SHOWN && <Text>And {errors.length - SHOWN} more.</Text>}
        </SectionMessage>
      )}
      {check && (
        <SectionMessage
          appearance={check.warnings.length > 0 ? 'warning' : 'success'}
          title={`${check.complete} of ${check.cases} tests have a complete pair of runs`}
        >
          <Text>
            {check.runs} runs read. {check.warnings.length === 0 ? 'Everything fits together.' : 'You can create the approval as it is, or correct it first.'}
          </Text>
          {check.warnings.map((w) => (
            <Text key={w}>{w}</Text>
          ))}
        </SectionMessage>
      )}
      <Inline space="space.100">
        <Button appearance={check ? 'default' : 'primary'} onClick={() => void run()} isDisabled={busy !== null}>
          {busy === 'check' ? 'Checking…' : 'Check'}
        </Button>
        {(check || pending) && (
          <Button appearance="primary" onClick={() => void create()} isDisabled={busy !== null}>
            {busy === 'create' ? 'Creating…' : pending ? 'Try again' : 'Create approval'}
          </Button>
        )}
      </Inline>
    </Stack>
  );
}
