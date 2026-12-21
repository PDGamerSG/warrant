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
    <SectionMessage appearance="discovery" title="The sample is ready. Everything in it is fictional">
      <Text>
        Read the answer for U-102 below. Then open the change request <Link href={`/browse/${issueKey}`}>{issueKey}</Link> and choose Assess braking
        tests in its ••• menu: alone it costs nothing, in one car with U-102 no test is left.
      </Text>
      <SectionMessageAction onClick={() => setAway(true)}>Put this away</SectionMessageAction>
    </SectionMessage>
  );
}
