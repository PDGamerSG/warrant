import React, { useEffect, useState } from 'react';
import { Link, List, ListItem, SectionMessage, Text } from '@forge/react';
import { api, failed } from './api';

/** Where to go once the sample is there. It goes away when the change request of the sample is tracked. */
export function NextStep({ loaded }: { /** Changes whenever the updates were read again. */ loaded: string }) {
  const [issueKey, setIssueKey] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    api
      .getSampleRequest()
      .then((r) => current && setIssueKey(!failed(r) && r.request && !r.request.updateId ? r.request.issueKey : null))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [loaded]);

  if (!issueKey) return null;
  return (
    <SectionMessage appearance="discovery" title="The sample is ready. Try this first">
      <List type="ordered">
        <ListItem>Read the answer for U-102 below: one changed number, and half of the braking tests stop counting.</ListItem>
        <ListItem>
          Open the change request <Link href={`/browse/${issueKey}`}>{issueKey}</Link> and choose Assess braking tests in its ••• menu. Warrant
          reads the new value out of the text.
        </ListItem>
        <ListItem>Alone, that change costs nothing. In one car with U-102, no test is left. All updates shows the two together.</ListItem>
      </List>
      <Text>Everything in the sample is fictional.</Text>
    </SectionMessage>
  );
}
