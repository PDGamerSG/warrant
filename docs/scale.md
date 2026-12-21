# How large it can get

Forge gives an app fixed limits: 150 database queries a second for a site, 4 MiB for one database answer, 25 seconds and 5 MB for one page request ([Forge SQL limits](https://developer.atlassian.com/platform/forge/limits-sql/), [invocation limits](https://developer.atlassian.com/platform/forge/limits-invocation/)). This page says how far Warrant stays inside them.

## What was measured

On 21 December 2026, with invented data for one large carmaker: 40 approvals with 22 or 44 tests, 2,000 software updates with 5 revisions and 10 assessments each, 500 test runs for each approval and 5,000 for one, 50 assumptions for each approval, 200 people.

The real page, agent and workflow functions ran against a store and a Jira that count every call. The same database code runs against TiDB, the database behind Forge SQL, in `npm run test:sql`. **None of this ran on Forge itself**, so the counts are measured and waiting times are not claimed.

| What | Database queries before | Now |
|---|---|---|
| Open an update | 2,304 | 16 |
| Other vehicles and releases around it, loaded after the answer | part of the above | 369 |
| Workflow rule on a work item Warrant does not know | 2,002 | 3 |
| Agent: list the updates | 16,002 | 252 |
| All updates | 362 | 244 |
| Change requests and releases in Jira | 329 | 129 |
| Daily check | 20,001 | 4,281 |

## How it stays inside

- What belongs to an approval is read once, however many of its updates a page shows.
- The answer for one update comes first. The comparison with other vehicles and releases follows.
- Queries beyond a first burst of 60 are spread out to 80 a second, so a large page takes a moment longer instead of being refused.
- Assessments are read 20 at a time and test runs 500 at a time, because each answer of the database has a size limit.
- Lists show the newest entries and say how many there are.

## Where it ends

- **About 3,600 test runs in one approval.** Beyond that, the page of an update is larger than Forge sends. An approval with all 44 tests rests on 88 runs, so this leaves room for many years of re-tests.
- **300 work items** are read for each search in Jira; the page says when there are more.
- **10 updates** can be decided as one release.
