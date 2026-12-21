import React, { useEffect, useState } from 'react';
import { Link, SectionMessage, SectionMessageAction, Text } from '@forge/react';
import { api, failed } from './api';

/** Where to go once the sample is there. It goes away when the change request of the sample is tracked, or when someone puts it away. */
export function NextStep({ loaded }: { /** Changes whenever the updates were read again. */ loaded: string }) {
  const [issueKey, setIssueKey] = useState<string | null>(null);
  const [away, setAway] = useState(false);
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

  if (!issueKey || away) return null;
  return (
    <SectionMessage appearance="discovery" title="Next: see what a second change does in the same car">
      <Text>
        Open <Link href={`/browse/${issueKey}`}>{issueKey}</Link>, a change request to warn the driver earlier. Alone it costs no test. In one car with
        U-102, none of the 10 counts. The Warrant panel on the work item says so. All of this is sample data.
      </Text>
      <SectionMessageAction onClick={() => setAway(true)}>Hide</SectionMessageAction>
    </SectionMessage>
  );
}
