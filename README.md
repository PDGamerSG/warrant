# Warrant

**Which braking tests still count after this software change?**

A carmaker changes one number in the emergency-braking software: brake 1.1 s before impact instead of 1.2 s. The car was approved on twenty test-track runs driven with the old number. Which of them still count?

UN R156 makes the manufacturer assess, for every software update, whether "test results no longer cover the vehicle" (paragraph 7.1.1.9 b; 7.1.1.10 b in its 01 series). India's emergency-braking standard AIS-185 says that further tests cover "only those parameters which are affected" (9.2). In November 2026 the Dutch authority had to decide this for a driver assistance system already on the road, and [found that the approval still holds](https://www.rdw.nl/en/news/2026/rdw-approves-changes-to-tesla-driver-assistance-system).

The question comes up often and is not cheap. By our count of [NHTSA data](https://data.transportation.gov/resource/6axg-epim), 179 of 891 US vehicle recalls in 2025 were fixed with software; in 2020 it was 64 of 782. One published estimate puts a full UN R152 test programme at [four working days and €24,000](https://www.mdpi.com/2673-7590/6/1/1).

Warrant is for the homologation engineer who has to give that answer. It works it out in Jira, test by test, with the runs behind it, and creates the re-tests the answer calls for.

![The answer for one changed number: 5 of 10 tests still count, and a grid shows what every other value would cost](docs/images/answer.png)

Built on Atlassian Forge for Codegeist 2026, Apps for Specialized Industries. Judges: start with [JUDGES.md](JUDGES.md). Every number has its check in [CLAIMS.md](CLAIMS.md).

## What it does

**Starts where the change is**

- **Reads a change request you already have.** On any Jira work item, *Assess braking tests* finds "change the warning lead time from 2.0 s to 2.2 s" in its text, quotes the sentence and shows the answer. It takes a value only when nothing else in the title, the text or the comments speaks against it; otherwise it asks. [Tested on requests it had never met](docs/reading.md), it still took a wrong value in about one of twenty, so the sentence always stands beside the answer and a person confirms. One more press makes that work item the tracked update.
- **Answers on the work item itself.** The Warrant panel on a change request shows how many tests still count, the sentence it was read from and the updates it cannot ship with, before anybody has opened Warrant. Where something is unclear, it shows the question.
- **Finds the ones nobody assessed.** Warrant looks through the open work items for texts that name a value of your approval, and lists each with its answer.
- **Answers by itself.** As a step in a Jira automation rule, it comments on a new change request: which tests still count, what it read, or which value is missing. Where a text only comes close to emergency braking, such as new camera software, it asks a person to look. Work items that have nothing to do with braking get no comment.
- **Works out every performance test:** still counts, still counts by a named assumption, needs new runs, or on hold. Each row names the lab reports and the reason. All 44 tests of UN R152 are modeled, for passenger cars and vans, and all of UN R131, for trucks and buses. One rule decides both.
- **Shows every test at every value.** A grid with the tests down and the values across, and the runs each cell would cost. Drag the value or press a column. The grid covers the whole range exactly, not by sampling.

![Change requests nobody has assessed, and the releases planned in Jira, each with its answer](docs/images/jira-work.png)

![The panel on a change request: all 10 tests still count, but in one car with another update none does](docs/images/panel.png)

**Finds what a single answer hides**

- **Several updates in one release.** Two updates can each leave the tests alone and still cost all of them together, because no test has seen both changes in one car. Warrant warns beside each update, works out any release you pick, and decides every fix version planned in Jira as one car would get it.
- **The same change on every vehicle.** A value that is fine on the car can cost 44 runs on the van. Every other approval gets its own answer, or a line that says it has no such value.
- **What it does not decide.** False reactions, failure warning, switching off, and every other regulation the changed software also serves. They stand under each answer, and the assessment asks for a person's answer and the document behind it, so that "all tests still count" never reads as "nothing left to do".

![Two updates that are fine alone lose every test in one release](docs/images/one-release.png)

**Does the work that follows**

- **Creates re-test tasks in Jira** when the reviewer confirms them, plans the test track, hands the lab a sheet and reads the filled one back from the work item.
- **Takes the lab's own table.** Columns are matched by name, m/s becomes km/h, OK becomes pass. A person checks the match, and Warrant checks every row.
- **Asks when a run was driven on the wrong software.** A lab can record when braking began and when the warning came. If that fits the approved software better than the new one the row names, Warrant adds nothing until a person confirms what was on the car.
- **Treats a failure as a failure.** A failed run holds its test, also when it lies inside an assumption. Once a run on the new values has failed, no assumption can carry the test; it needs two runs of its own.
- **Counts days, not only runs.** Enter how many runs your team drives in a day, and Warrant shows days on the track. For a release with a date in Jira it gives the last day to start, and says when that day has passed.
- **Shows what would save runs:** one study over the changed value, the tests it would have to cover and the runs it saves.
- **Saves the assessment** UN R156 asks for: scope, evidence, notification and authority status, with the full configuration before and after. It shows as out of date as soon as the update, the evidence or an assumption changes.
- **Asks a second person.** Someone other than the author signs the assessment or objects to it. A stricter workflow rule waits for that signature.
- **Makes the dossier for the Technical Service:** a PDF, on the work item or to save, with the change, the reports behind every test, the assumptions, every failed run and its cause, and what was not decided.
- **Moves on with the approval.** Once an extension is recorded as granted, new updates start from that software. Runs are still compared with the software they were driven on, so a chain of small steps never adds up unseen.
- **Keeps the braking part of the RXSWIN register** (UN R156 7.1.2.3): the software behind every identification number, before and after each update.

![Braking began when the approved software would brake, so Warrant asks which software was on the car](docs/images/wrong-software.png)

![A lab's own table: columns matched by name, units converted](docs/images/lab-table.png)

**Fits the team**

- **Works on your own approval.** Paste two tables, the approved software values and the approval runs. Warrant checks every row before it stores anything. A bundled sample shows the whole flow without any data.
- **Lives with version numbers.** Nearly every update raises the controller's version, and that alone would cost every test. An engineer can state, by name and with a basis, that nothing else in braking changed. The answer, the assessment and the dossier say that they rest on it.
- **Keeps assumptions honest.** Each has an author, a basis, named tests and, if you want, a last valid day. It can be withdrawn but not edited, and before that Warrant names every update that rests on it and the runs it would cost.
- **Answers and acts in Rovo.** "Which braking tests does the change in this work item affect?" The rules compute the answer; the agent phrases it. It can also track the change, leave its answer on the work item and create the re-test tasks. For each it needs a code that only its own preview gives out, and Rovo shows its review card, with everything that will be written on it. [A recorded session](docs/agent-session.md) shows both, and [twelve fixed questions](docs/agent-check.md) show how well it answers.

![The agent names the last day to start driving, and what an unassessed change does to it](docs/images/agent-release.png)

- **Watches the work:** an overview, also as a dashboard widget; a history; workflow rules that stop Jira from closing an update with open tests or without a second signature; and a daily check that comments when an assumption is about to end, or when a release in Jira is running out of time for its runs.

Warrant supports the reviewer's decision. It does not certify or approve anything, and the approval authority may ask for more tests (R152 7.1.2).

## How far you can trust the answer

| Check | Result | Run it |
|---|---|---|
| Automated tests | 814 pass | `npm test` |
| Change requests written without sight of the reader, first run on each set | a wrong value in 12 of 60, then 6 of 80, then 5 of 100 | [how it was done](docs/reading.md) |
| Database code and all migrations on an empty TiDB, the database behind Forge SQL | pass, with the same tests as the in-memory store | `npm run test:sql` (needs Docker) |
| Second implementation of the rule, compared on 20,000 random scenarios, half for each regulation (339,000 decisions) | 0 disagreements | `npx vitest run test/reference` |
| Mistakes planted in the engine, one at a time | 31 of 31 caught by that comparison | `npm run check:mistakes` |
| Size: 40 approvals, 2,000 updates, 24,500 runs | opening an update takes 16 database queries; [measured, not on Forge](docs/scale.md) | |
| Speeds, tolerances, conditions and impact limits | checked against OJ L 2024/2497 (R152) on 19 December and OJ L 2025/1329 (R131) on 21 December 2026 | [`regulation.ts`](src/engine/regulation.ts), [`r131.ts`](src/engine/r131.ts) |

Most of the random decisions are tests without usable evidence. The others, more than 20,000, cover every state and every reason under both regulations. Both implementations come from the same author and the same [written rule](docs/evidence-rule.md), so this shows that the code follows the rule. It does not show that the rule is right. No homologation engineer has reviewed it yet.

The sample approval, lab reports and runs are fictional and labelled SAMPLE.

## How it is built

```mermaid
flowchart LR
  subgraph Jira
    Page[Project page]
    Action[Action on any work item]
    Context[Issue context panel]
    Issues[(Update issues and re-test tasks)]
  end
  subgraph Rovo
    Agent[Agent and skill]
    MCP[MCP tools]
  end
  Page --> Resolvers
  Action --> Resolvers
  Widget[Dashboard widget] --> Resolvers
  Rule[Workflow rules] --> Engine
  Auto[Step in automation rules] --> Engine
  Auto -- comments --> Issues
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
| `src/engine/` | The evidence rule, the tests of R152 and R131, run counting, the value map, merging a release. No Forge imports |
| `src/records/` | The R156 assessment: snapshot, digest, the dossier and its PDF, the file to verify, the RXSWIN register |
| `src/rovo/` | Answers for the agent, the skill and MCP, and the agent prompt |
| `src/approvals/` | The approval as data: the catalog, setting one up, assumptions, the approved software over time |
| `src/updates/`, `src/evidence/`, `src/tasks/` | Updates, reading a change request, releases, other vehicles, what Jira knows about releases and unassessed changes, workflow rules, the automation step, daily check, results from a paste or a file, a lab's own columns, resolutions, re-test tasks |
| `src/privacy/` | Reporting stored accounts to Atlassian, erasing closed ones |
| `src/jira/` | Preflight, exactly-once issue creation, the Jira client |
| `src/db/`, `src/setup/` | Forge SQL schema and store, setup with retry |
| `src/view/`, `src/frontend/` | View models and UI Kit pages |
| `skills/assess-update-evidence/` | The Rovo skill |
| `test/reference/` | The second implementation and the scenario generator |
| `docs/` | The written rule, how well a change request is read, how well the agent answers, how large it can get, and a recorded session |
| `test/sql/` | One set of storage tests, run on the in-memory store and on TiDB |

Decisions worth knowing:

- **Jira's permissions are Warrant's permissions.** Whoever can open the update's work item sees the review, and nobody else sees that it exists. Whoever can edit it is the reviewer. Jira calls run as the signed-in user; an update also needs its approval's work item. Two things run as the app: one check, to tell a deleted work item from one you may not see, and the daily check, which reads the fix versions of updates and comments on them. An agent answer for a hidden update reads the same as for one that does not exist.
- **No duplicate issues.** Each issue Warrant creates has an operation record written first and a marker set in the same request. If Jira's response is lost, Warrant looks for the marker before it tries again.
- **Approvals cannot leak into each other.** Every query is scoped to one approval, and starting over with the sample leaves yours alone.
- **No stale decisions.** A revision, a task confirmation and an assessment each name the version they were based on. The database rejects them if something newer exists.
- **Built for thousands of updates.** What belongs to an approval is read once for all of its updates, heavy comparisons follow the answer, and queries are spread to stay under Forge's limit. [Numbers](docs/scale.md).
- **A fingerprint outside the file.** A saved assessment can be attached as a file. Its SHA-256 goes into a comment beside it, because a fingerprint inside a file proves nothing about that file. [`verify-assessment.mjs`](scripts/verify-assessment.mjs) compares the two without Warrant.
- **No data leaves Atlassian.** There are no external calls and no model calls in the app's own code. Scopes: `read:jira-work`, `write:jira-work`, and `report:personal-data` to report the stored account IDs to Atlassian and erase closed ones. [PRIVACY.md](PRIVACY.md) lists what is stored.

## Limits

- An approval is set up by pasting tables, up to 100 runs and 80 software values; results can be added after that. After that only a granted extension moves its software. A table in the lab's own columns is matched by name; there is no direct connection to a test-management system.
- Only UN R152 and UN R131 are modeled, and of them the performance tests. False reactions, failure warning, switching off, the electronic-systems assessment and other regulations are named, and a person answers them; Warrant does not decide them. See [what the rule leaves out](docs/evidence-rule.md#what-it-leaves-out).
- Trucks and buses are assessed against R131 02 series, as published in OJ L 2025/1329. Where the target meets the front of the vehicle (6.6.1) has no column in the results, so the lab has to confirm it.
- Cars and vans are assessed against R152 02 series, Supplement 3. Supplements 4 and 5, in force since September 2025 and January 2026, and [Supplement 6](https://docs.un.org/en/ECE/TRANS/WP.29/2026/84), adopted in June 2026, change no speed or limit. Supplement 4 allows validated simulation for some tests, and for an extension the share of driven tests is agreed with the authority (6.11.3.1), so it may accept fewer driven runs than Warrant counts.
- The assessment covers what UN R156 asks about evidence, notification and approval. Target vehicles, safe execution of the update and informing the driver are not part of it.
- A change is read from a work item by fixed rules, in English, for the values and components of your approval. New ways to write it can be misread: see [how well a change request is read](docs/reading.md).
- A second person's signature was tested automatically only, because our test sites have one user. That the author is refused was seen in Jira.
- The browser may ask once whether Warrant may download several files.
- The dashboard widget needs Jira's new dashboards, which Atlassian is still rolling out. Our test sites do not have them yet, so the widget has been deployed but not seen running.
- MCP access from outside Atlassian needs an admin to turn it on: admin.atlassian.com, **Apps > Connected apps > Warrant > Tools**. The MCP tools only read.

## Development

Node.js 22.23+ or 24.22+ (see `.nvmrc`).

```bash
npm install
npm run check
npx forge login      # once, with an Atlassian API token
npx forge deploy
npx forge install
```

The source is public so that it can be reviewed. All rights reserved.
