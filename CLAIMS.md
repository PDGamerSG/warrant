# Claims, and where to check them

One line for each number or promise in the submission. Commands run in this repository after `npm install`.

| Claim | Check it |
|---|---|
| U-102: 5 of 10 tests still count, 9 new runs instead of 20 | [`test/judge-path.test.ts`](test/judge-path.test.ts), which follows the numbers of the guide; the refusal of the workflow rule is in [`test/updates/team.test.ts`](test/updates/team.test.ts) |
| All 44 UN R152 performance tests, with their speeds and limits | [`src/engine/regulation.ts`](src/engine/regulation.ts), against paragraphs 6.4 to 6.7 and 5.2.1.4, 5.2.2.4, 5.2.3.4 of [OJ L 2024/2497](https://eur-lex.europa.eu/eli/reg/2024/2497/oj) |
| Every UN R131 performance test for trucks and buses | [`src/engine/r131.ts`](src/engine/r131.ts), against paragraphs 6.4 to 6.6, 5.2.1.4 and 5.2.2.4 of [OJ L 2025/1329](https://eur-lex.europa.eu/eli/reg/2025/1329/oj); written out a second time in [`test/engine/r131.test.ts`](test/engine/r131.test.ts) |
| Two runs for each test, one repeat | R152 6.10.1, R131 6.9.1; [`docs/evidence-rule.md`](docs/evidence-rule.md) |
| A new version number costs every test until a named engineer states that nothing else in braking changed | [`test/engine/versions.test.ts`](test/engine/versions.test.ts), [`test/approvals/statements.test.ts`](test/approvals/statements.test.ts) |
| A failed run is never outvoted | [`test/engine/failures.test.ts`](test/engine/failures.test.ts) |
| A second implementation agrees on 20,000 random scenarios, half for each regulation | `npx vitest run test/reference` |
| 31 of 31 planted mistakes are caught | `npm run check:mistakes` |
| The grid of values is exact, not sampled | [`test/engine/evidence-map.test.ts`](test/engine/evidence-map.test.ts) |
| A value is asked for when something else in the request speaks against it: a condition, another number, a "do not", the opposite aim | [`test/updates/read-change.test.ts`](test/updates/read-change.test.ts), [`test/updates/doubts.test.ts`](test/updates/doubts.test.ts) |
| On requests it had never met, the reader took a wrong value in 12 of 60, then 6 of 80, then 5 of 100, then 5 of another 100 | [`docs/reading.md`](docs/reading.md), which names the commits that repeat each first run |
| A comment that gives another value, or turns a change down, is noticed | [`test/updates/comments.test.ts`](test/updates/comments.test.ts) |
| Two updates can lose every test only together; planned Jira releases are decided this way | [`test/updates/release.test.ts`](test/updates/release.test.ts), [`test/updates/jira-releases.test.ts`](test/updates/jira-releases.test.ts) |
| The panel on a change request answers without a click, and other work items cost one read | [`test/updates/request-panel.test.ts`](test/updates/request-panel.test.ts) |
| Change requests nobody assessed are found | [`test/updates/inbox.test.ts`](test/updates/inbox.test.ts) |
| The daily check says once that driving has to start for a release, and once that it is too late | [`test/updates/team.test.ts`](test/updates/team.test.ts), "for a release with a date in Jira" |
| Days on the track come from the team's own pace, never from a figure of ours | [`test/approvals/pace.test.ts`](test/approvals/pace.test.ts), [`test/engine/track.test.ts`](test/engine/track.test.ts) |
| A run whose timing fits other software is not stored until a person confirms it | [`test/evidence/software-doubt.test.ts`](test/evidence/software-doubt.test.ts) |
| Asked of 1,212 published runs of nine real cars, that question goes the wrong way about one time in seven for the start of braking, and one in four for the warning | [`docs/real-runs.md`](docs/real-runs.md), [`test/evidence/real-runs.test.ts`](test/evidence/real-runs.test.ts) |
| The automation step stays silent on other work items and never repeats itself | [`test/updates/rule-step.test.ts`](test/updates/rule-step.test.ts) |
| The agent writes nothing without the code of its own preview, and the review card says what is written | [`test/rovo/answers.test.ts`](test/rovo/answers.test.ts), "tracking" and "leaving the answer"; [`test/rovo/agent-inputs.test.ts`](test/rovo/agent-inputs.test.ts); [a recorded session](docs/agent-session.md) |
| Of twelve fixed questions, the agent answered nine right the first time and two not; Rovo itself refused the twelfth. After two changes to the app the two were right as well | [`docs/agent-check.md`](docs/agent-check.md) |
| Eight work items were assigned to the agent. None of its numbers was wrong. Two answers had links that lead nowhere, and one asked a needless question | [`docs/agent-check.md`](docs/agent-check.md) |
| The browser preview is built from the app's own rule and reader, and shows the refusal in the words of the workflow rule | [`test/preview.test.ts`](test/preview.test.ts) |
| Asked whether a release can ship, the tool names the missing runs and never says yes | [`test/rovo/answers.test.ts`](test/rovo/answers.test.ts) |
| A change request is matched to the vehicle it is about | [`test/updates/inbox.test.ts`](test/updates/inbox.test.ts), [`test/updates/rule-step.test.ts`](test/updates/rule-step.test.ts) |
| A hidden update reads the same as one that does not exist | [`test/rovo/answers.test.ts`](test/rovo/answers.test.ts), [`test/updates/permissions.test.ts`](test/updates/permissions.test.ts) |
| The author can never be the second signature | [`test/records/sign.test.ts`](test/records/sign.test.ts) |
| An impact speed from a lab's table is never rounded down | [`test/evidence/lab-table.test.ts`](test/evidence/lab-table.test.ts) |
| An assessment file can be checked without Warrant | [`scripts/verify-assessment.mjs`](scripts/verify-assessment.mjs), with the SHA-256 from the Jira comment |
| 16 database queries to open an update among 2,000 | [`docs/scale.md`](docs/scale.md) says how it was measured, and that it did not run on Forge |
| No outside calls, three permissions | [`manifest.yml`](manifest.yml): no `permissions.external`, no remotes |
| In November 2026 the Dutch authority decided that an approval still holds after a software change | [RDW, 3 November 2026](https://www.rdw.nl/en/news/2026/rdw-approves-changes-to-tesla-driver-assistance-system). It is about driver assistance (UN R171), not emergency braking |
| In three US recalls the maker's own report names an earlier software update as the cause: 18V-625, 21V-846 (11,728 cars), 24V-777 | The reports are linked in [`docs/recalls.md`](docs/recalls.md). Warrant would not have found these faults |
| 39 US recalls since 2015 are about automatic emergency braking or its warning, 875,266 vehicles; the remedy of 18 names software | [This query](https://data.transportation.gov/resource/6axg-epim.json?$select=count%28%2A%29%2Csum%28potentially_affected%29%2Csum%28case%28upper%28corrective_action%29%20like%20%27%25SOFTWARE%25%27%2C1%2Ctrue%2C0%29%29&$where=nhtsa_id%20in%28%2715V301000%27%2C%2715V366000%27%2C%2715V728000%27%2C%2716V756000%27%2C%2716V873000%27%2C%2718V620000%27%2C%2718V625000%27%2C%2719V539000%27%2C%2719V540000%27%2C%2719V907000%27%2C%2720V144000%27%2C%2720V262000%27%2C%2720V306000%27%2C%2721V846000%27%2C%2721V982000%27%2C%2722V107000%27%2C%2722V317000%27%2C%2722V334000%27%2C%2723V017000%27%2C%2723V395000%27%2C%2723V489000%27%2C%2723V805000%27%2C%2724V133000%27%2C%2724V349000%27%2C%2724V440000%27%2C%2724V613000%27%2C%2724V649000%27%2C%2725V035000%27%2C%2725V044000%27%2C%2725V346000%27%2C%2725V711000%27%2C%2725V712000%27%2C%2725V746000%27%2C%2726V215000%27%2C%2726V247000%27%2C%2726V316000%27%2C%2726V541000%27%2C%2726V744000%27%2C%2726V812000%27%29) returns the three totals from the agency's data. The selection is ours: [`docs/recalls.csv`](docs/recalls.csv). The US has no UN approvals |
| The UN's vehicle forum adopted a model paragraph: software versions and system parameters that influence performance are appended to the test report | [WP.29/2025/147](https://docs.un.org/en/ECE/TRANS/WP.29/2025/147), paragraph 3, adopted in November 2025 ([WP.29/1188](https://docs.un.org/en/ECE/TRANS/WP.29/1188), paragraph 82). For R152 and R131 it is a proposal, [GRVA/2026/27](https://docs.un.org/en/ECE/TRANS/WP.29/GRVA/2026/27), and not in force |
| Over 10,623 real recall texts, which ask for no change, the reader took a value in 2, both wrong; after the fix in none | [`docs/reading.md`](docs/reading.md#real-texts); the two sentences are in [`test/updates/read-change.test.ts`](test/updates/read-change.test.ts) |
| A UN R152 test programme: four working days, €24,000 | An estimate in [Toth and Pekk, 2025](https://www.mdpi.com/2673-7590/6/1/1), Table 7. Fewer runs save track time; preparation and evaluation days stay |

**What we do not claim:** that the rule is right, or that a change request is always read correctly. The approval and every test result are fictional, and no homologation engineer has reviewed the rule yet.
