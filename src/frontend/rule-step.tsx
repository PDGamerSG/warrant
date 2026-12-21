// The form of Warrant's step in a Jira automation rule. One field, filled in already.

import React, { useEffect } from 'react';
import ForgeReconciler, { HelperMessage, Label, Spinner, Stack, Text, Textfield, useProductContext } from '@forge/react';
import { view } from '@forge/bridge';

const THIS_WORK_ITEM = '{{issue.key}}';

function App() {
  const context = useProductContext();
  const inputs = (context?.extension as { data?: { inputs?: { workItem?: string } } } | undefined)?.data?.inputs;
  const saved = inputs?.workItem;

  // The rule editor takes a form as filled in only after it was handed over once.
  useEffect(() => {
    if (context && !saved) void view.submit({ workItem: THIS_WORK_ITEM });
  }, [context, saved]);

  if (!context) return <Spinner size="small" label="Loading" />;
  return (
    <Stack space="space.150">
      <Text>
        Reads the software change out of the work item and writes a comment: which UN R152 braking tests still count, and how many
        must be driven again. Work items that name no braking value get no comment.
      </Text>
      <Stack space="space.050">
        <Label labelFor="rule-work-item">Work item</Label>
        <Textfield
          id="rule-work-item"
          name="workItem"
          defaultValue={saved ?? THIS_WORK_ITEM}
          onChange={(e: { target: { value?: string } }) => void view.submit({ workItem: (e.target.value ?? '').trim() })}
        />
        <HelperMessage>{`${THIS_WORK_ITEM} is the work item the rule runs on.`}</HelperMessage>
      </Stack>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
