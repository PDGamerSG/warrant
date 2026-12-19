# Warrant

**Which braking tests still count after this software change?**

A carmaker changes one number in the emergency-braking software: brake 1.1 s before impact instead of 1.2 s. The car was approved on twenty test-track runs driven with the old number. Which of them still count?

UN R156 makes the manufacturer assess, for every software update, whether "test results no longer cover the vehicle" (paragraph 7.1.1.9 b; 7.1.1.10 b in its 01 series). India's braking standard AIS-185 says what should follow: new tests "for only those parameters which are affected" (9.2). Getting it wrong is costly. In 2025 a US recall of 11,469 cars went back to the software of their brake control module ([NHTSA 25V-392](https://static.nhtsa.gov/odi/rcl/2025/RCLRPT-25V392-9331.pdf)).

Warrant gives the answer in Jira, case by case, with the runs behind it. Then it creates the re-tests the answer calls for.

Built on Atlassian Forge for Codegeist 2026, Apps for Specialized Industries. Judges: start with [JUDGES.md](JUDGES.md).

## What it does

- **Decides every UN R152 test case** for a software update: keeps evidence, keeps it by a named assumption, needs new runs, or on hold. Each row names the lab reports and the reason. All 44 performance cases are modeled: cars, pedestrians and bicycles as targets, passenger cars and vans as vehicles.
- **Works on your own approval.** Paste two tables, the approved software values and the approval runs. Warrant checks every row before it stores anything. A bundled sample shows the whole flow without any data.
- **Moves the value live.** Drag the brake threshold and watch which cases keep their evidence and how many new runs each value costs. The chart covers the whole range exactly, not by sampling.
- **Assesses any change**: other braking values, several at once, or new component versions. A value can be declared to affect only some tests, so a new pedestrian threshold leaves car-to-car evidence alone.
- **Keeps assumptions honest.** Each has an author, a basis, named cases and, if you want, a last valid day. It can be withdrawn but not edited.
- **Treats a failure as a failure.** A failed run holds its case, also when it lies inside an assumption. Once a run on the new values has failed, no assumption can carry the case; it needs two runs of its own.
- **Creates re-test tasks in Jira** when the reviewer confirms them. A later revision reuses the open task instead of making a second one.
- **Plans the test track.** The runs to drive, ordered so that load and target change rarely. The sheet for the lab goes out as a file on the Jira work item, and the filled one is read from there, also when a spreadsheet saved it with semicolons and decimal commas.
- **Shows what would save runs.** One study over the changed value, the cases it would have to cover and the runs it saves; or, when several values changed, what each of them costs. The evidence rule itself does the counting.
- **Saves the R156 assessment:** scope, evidence, notification and authority status, with the full configuration before and after. It shows as out of date as soon as the update, the evidence or an assumption changes, and any edit after saving shows. One click posts it to the Jira work item, or attaches it as a file that [anyone can verify](scripts/verify-assessment.mjs) without Warrant.
- **Keeps the RXSWIN register** that R156 asks for (7.1.2.3): for every software identification number, the software and braking values behind it before and after each update, and where its integrity data is. It objects when an extension was granted and the number stayed the same.
- **Answers and acts in Rovo.** "What happens to U-102 if the brake threshold is 0.9 s?" The rules compute the answer; the agent phrases it. It can also plan the track and create the re-test tasks: it lists them, asks, and the app accepts only the code of that list.
- **Watches the team's work.** An overview of every update, also as a dashboard widget; a history of who did what; a workflow rule that stops Jira from closing an update with open cases; and a daily check that comments when an assumption is about to end.

Warrant supports the reviewer's decision. It does not certify or approve anything, and the approval authority may ask for more tests (R152 7.1.2).

## How far you can trust the answer

| Check | Result | Run it |
|---|---|---|
| Automated tests | 424 pass | `npm test` |
| Database code and all migrations on an empty TiDB, the database behind Forge SQL | pass, with the same tests as the in-memory store | `npm run test:sql` (needs Docker) |
| Second implementation of the rule, compared on 10,000 random scenarios (220,000 case decisions) | 0 disagreements | `npx vitest run test/reference` |
| Mistakes planted in the engine, one at a time | 23 of 23 caught by that comparison | `npm run check:mistakes` |
| Speeds, tolerances, conditions and impact limits | checked against OJ L 2024/2497 on 19 December 2026 | [`regulation.ts`](src/engine/regulation.ts) |

About 95% of the random decisions are cases without usable evidence. The other 10,500 or so cover every state and every reason. Both implementations come from the same author and the same [written rule](docs/evidence-rule.md), so this shows that the code follows the rule. It does not show that the rule is right. No homologation engineer has reviewed it yet.

The sample approval, lab reports and runs are fictional and labelled SAMPLE.

## How it is built

```mermaid
flowchart LR
  subgraph Jira
    Page[Project page]
    Context[Issue context panel]
    Issues[(Update issues and re-test tasks)]
  end
  subgraph Rovo
    Agent[Agent and skill]
    MCP[MCP tools]
  end
  Page --> Resolvers
  Widget[Dashboard widget] --> Resolvers
  Rule[Workflow rule] --> Engine
  Daily[Daily check] --> Engine
  Daily -- comments --> Issues
  Context --> Resolvers
  Agent --> Answers[Answers]
  MCP --> Answers
  Resolvers --> Engine[Evidence engine, pure TypeScript]
  Answers --> Engine
  Resolvers --> SQL[(Forge SQL)]
  Answers --> SQL
  Resolvers -- as the user --> Issues
  Answers -- as the user --> Issues
```

| Path | What it holds |
|---|---|
| `src/engine/` | The evidence rule, the R152 cases, run counting and the value map. No Forge imports |
| `src/records/` | The R156 assessment: snapshot, digest, supersession, the file to verify, the RXSWIN register |
| `src/rovo/` | Answers for the agent, the skill and MCP, and the agent prompt |
| `src/approvals/` | The approval as data: the catalog, setting one up, assumptions |
| `src/updates/`, `src/evidence/`, `src/tasks/` | Updates, revisions, overview, workflow rule, daily check, results from a paste or a file, resolutions, re-test tasks |
| `src/privacy/` | Reporting stored accounts to Atlassian, erasing closed ones |
| `src/jira/` | Preflight, exactly-once issue creation, the Jira client |
| `src/db/`, `src/setup/` | Forge SQL schema and store, setup with retry |
| `src/view/`, `src/frontend/` | View models and UI Kit pages |
| `skills/assess-update-evidence/` | The Rovo skill |
| `test/reference/` | The second implementation and the scenario generator |
| `test/sql/` | One set of storage tests, run on the in-memory store and on TiDB |

Decisions worth knowing:

- **Jira's permissions are Warrant's permissions.** Whoever can open the update's issue sees the review. Whoever can edit it is the reviewer. Jira calls run as the signed-in user; an update also needs its approval's work item. Two things run as the app: one check, to tell a deleted work item from one you may not see, and the comments of the daily check. An agent answer for a hidden update reads the same as for one that does not exist.
- **No duplicate issues.** Each issue Warrant creates has an operation record written first and a marker set in the same request. If Jira's response is lost, Warrant looks for the marker before it tries again.
- **Approvals cannot leak into each other.** Every query is scoped to one approval, and starting over with the sample leaves yours alone.
- **No stale decisions.** A revision, a task confirmation and an assessment each name the version they were based on. The database rejects them if something newer exists.
- **No data leaves Atlassian.** There are no external calls and no model calls in the app's own code. Scopes: `read:jira-work`, `write:jira-work`, and `report:personal-data` to report the stored account IDs to Atlassian and erase closed ones. [PRIVACY.md](PRIVACY.md) lists what is stored.

## Limits

- An approval is set up by pasting tables, up to 100 runs and 80 software values, and cannot be edited afterwards. There is no import from a test-management system.
- Only UN R152 is modeled, and of it the performance tests. False reactions and the electronic-systems assessment are not. See [what the rule leaves out](docs/evidence-rule.md#what-it-leaves-out).
- Every approval is assessed against R152 02 series, Supplement 3. Later supplements are not modeled. Supplement 4 allows validated simulation for some tests, so the Technical Service may accept fewer driven runs than Warrant counts.
- The dashboard widget needs Jira's new dashboards, which Atlassian is still rolling out. Our test sites do not have them yet, so the widget has been deployed but not seen running.
- MCP access from outside Atlassian needs a site admin to turn it on. The MCP tools only read.

## Development

Node.js 22.23+ or 24.22+ (see `.nvmrc`).

```bash
npm install
npm run check
npx forge login      # once, with an Atlassian API token
npx forge deploy
npx forge install
```
