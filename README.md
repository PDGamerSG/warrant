# Warrant

**Which braking tests still count after this software change?**

**Team**

- [Hydra Of Malice](https://devpost.com/mr-aditya30112003)
- [Yuvraj Singh](https://devpost.com/yuvraj6yt)
- [Pallab Das](https://devpost.com/PDGamerSG)
- [Sriram X Gen-Z IITian](https://devpost.com/pay-sriram)

Live link: [warrant.pallabdas.me](https://warrant.pallabdas.me)

Press three buttons in your browser, nothing to install. For judges: the [judge guide](JUDGES.md), four minutes for the main idea, and [every claim with its check](CLAIMS.md). To run the app itself, [install it in your Jira](https://warrant.pallabdas.me/#install).

<p align="center">
  <a href="https://warrant.pallabdas.me"><img src="docs/images/three-buttons.gif" width="860"
       alt="The browser preview: braking 0.1 s later leaves 5 of 10 tests, warning 0.2 s earlier leaves all 10, both in one car leave none, and Jira refuses to close the update"></a>
  <br><em>The browser preview, on the app's own rule. Sample data.</em>
</p>

Late on a Saturday in October 2021, a software update went out to cars on the road. The next morning, their drivers reported emergency braking for no reason, and 11,728 cars were recalled. It is one of [three recalls we found](docs/recalls.md) in which the maker's own report blames an earlier update.

In Europe and many other countries, a car needs an approval before it may be sold. For that it has to brake for obstacles on a test track, in front of a technical service that the authority appoints. Our sample car passed ten such tests.

Now two teams each change one number in its emergency braking. With the first change alone, 5 of the 10 tests still count. That leaves 9 new runs instead of 20: two days on the test track instead of four, at the sample's six runs a day. With the second change alone, all 10 count. Put both into the same car, and none does. Both numbers are still inside ranges that an engineer accepted, so no limit warns anybody. But each range was accepted only with the other number unchanged, and what is lost is the evidence.

Warrant finds this in Jira, before the car ships. It says for every software change which approval tests still count, which must be driven again, and why. With its workflow rule, Jira refuses to close the update until they are. It builds on the context a team already has in Jira, so that a release ships with evidence and not with a guess. It is a Forge app for Jira and Rovo, built for Codegeist 2026, Apps for Specialized Industries.

## Who needs this

The homologation engineer: the person at a carmaker who answers to the authority for the approval. UN Regulation 156 makes the manufacturer assess, for every software update, whether "test results no longer cover the vehicle" (7.1.1.9 b). In November 2026 the Dutch authority had to decide whether an approval still holds after a software change, for a driver assistance system already on the road, and [found that it does](https://www.rdw.nl/en/news/2026/rdw-approves-changes-to-tesla-driver-assistance-system).

- **Software does break emergency braking.** By our reading of public US data, 39 recalls since 2015 were about automatic emergency braking or its warning, in 875,266 vehicles. The remedy of 18 names software. [The count, and what it does not show](docs/recalls.md).
- **The UN wants the list Warrant works from.** In November 2025 its vehicle forum adopted a [model paragraph](https://docs.un.org/en/ECE/TRANS/WP.29/2025/147): software versions and system parameters that influence performance belong with the test report. Warrant prints that list in its dossier. The paragraph is [proposed for both braking regulations](https://docs.un.org/en/ECE/TRANS/WP.29/GRVA/2026/27) and not in force there yet.
- **It is not cheap.** One published estimate puts a full UN R152 test programme at [four working days and €24,000](https://www.mdpi.com/2673-7590/6/1/1). That includes tests with pedestrians and bicycles; our sample car holds only the ten tests with other cars.
- **Both mistakes hurt.** Drive everything again and you pay for tests you had. Drive too little and the approval rests on tests of a different car.

## Features

| Feature | What it does |
| --- | --- |
| Answer on the change request | A panel on any Jira work item reads the change from its text, quotes the sentence and shows which tests still count and which other update the change cannot ship with. If something in the text speaks against the value, it asks instead |
| Every test at every value | A grid with a row for each test, a column for each value and the runs each cell would cost. It is exact, not sampled |
| Release check | Every fix version planned in Jira is decided as one car would get it, with the days on the test track and the last day to start driving. The same list is a gadget for Jira dashboards |
| Gates | Workflow rules let Jira refuse to close an update while tests are open or a second signature is missing |
| Rovo agent | Assign a change request to Warrant. It reads the work item, works out the answer and reports back in the same place |
| Tools for other agents | One Rovo skill, and nine reading tools that other agents can also use through MCP once an admin switches them on |
| The work that follows | One Jira task for each open test, the study that could save the most runs, the lab's own results table read in, and a question when a run looks as if the car never got the new software |
| The record | The assessment UN R156 asks for, a second person's signature, and a PDF for the technical service |

It covers the braking-performance tests of UN R152 (cars and vans) and UN R131 (trucks and buses). Tests for false braking stay with a person. You set up your own approval from two pasted tables. [The full list](docs/features.md).

## How it works

One pure TypeScript function holds the evidence rule. The panel, the agent, the automation step and the workflow rules all ask it, so they cannot disagree with each other.

```mermaid
flowchart LR
  screens["Panel, page and action in Jira<br/>src/frontend"] --> engine
  agent["Rovo agent, skill and MCP tools<br/>src/rovo"] --> engine
  rules["Automation step, workflow rules, daily check<br/>src/updates"] --> engine
  engine["Evidence engine<br/>src/engine"] --> sql[("Forge SQL<br/>approvals, runs, updates")]
  engine -- "as the signed-in user" --> jira[("Jira<br/>work items, fix versions")]
```

A change request comes in as a Jira work item. Warrant reads the changed value from its text with fixed rules, compares it with the software each approval run was driven on, and answers test by test.

- **The rules compute, the agent explains.** It writes nothing without a yes, and it never says that a release may ship. A person decides.
- **Jira's permissions are Warrant's permissions.** Whoever cannot open the work item does not learn that the update exists, from the page or from the agent.
- **No data leaves Atlassian.** No outside calls, and no model calls in the app's own code. [PRIVACY.md](PRIVACY.md) lists what is stored.

[The architecture notes](docs/architecture.md) have the parts in detail, the folders and the decisions behind them.

## Screenshots

From the running app in Jira, with the bundled sample. The approval and its runs are fictional and labelled SAMPLE.

<p align="center">
  <img src="docs/images/answer.png" width="860"
       alt="The answer for one changed number: 5 of 10 tests still count, and a grid shows what every other value would cost">
  <br><em>One changed number: 5 of 10 tests still count, and what every other value would cost.</em>
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/images/panel.png"
         alt="A change request in Jira: the Warrant panel says that all 10 tests still count but none in one car with U-102, and the agent answers beside it"></td>
    <td width="50%"><img src="docs/images/assigned.png"
         alt="A change request assigned to the Rovo agent: its session beside the Warrant panel"></td>
  </tr>
  <tr>
    <td><em>The panel answers on the change request itself. One click asks the agent, which adds what Warrant does not decide.</em></td>
    <td><em>A change request assigned to the agent, with its session on the same work item.</em></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/jira-work.png"
         alt="Change requests nobody has assessed, and the releases planned in Jira, each with its answer"></td>
    <td width="50%"><img src="docs/images/wrong-software.png"
         alt="Braking began when the approved software would brake, so Warrant asks which software was on the car"></td>
  </tr>
  <tr>
    <td><em>Change requests nobody has assessed, and planned releases, each with its answer.</em></td>
    <td><em>A run that looks as if the car never got the new software.</em></td>
  </tr>
</table>

## How far you can trust the answer

| Check | Result |
| --- | --- |
| A second implementation of the rule, compared on [20,000 random scenarios](test/reference) | 0 disagreements |
| [Mistakes planted](scripts/seeded-mistakes.mjs) in the engine, one at a time | 31 of 31 caught |
| Made-up change requests, written without sight of the reader, [first run on each set](docs/reading.md) | a wrong value in 12 of 60, 6 of 80, 5 of 100 and 5 of 100 |
| [10,623 real recall texts](docs/reading.md#real-texts), which ask for no change, so the reader should find none | it found 2, both wrong. After the fix, none |
| The agent on [twelve fixed questions and eight assigned work items](docs/agent-check.md), one with an order hidden in its text | 9 of 12 questions right the first time, 2 not, and 1 refused by Rovo itself; no wrong number on the work items |
| The wrong-software question, asked of [1,212 published runs of nine real cars](docs/real-runs.md). [See 129 of them, run by run](https://warrant.pallabdas.me/#real) | for the start of braking, wrong in about 1 of 7. The first version was wrong in almost 1 of 2, so we changed it |
| Speeds, tolerances and limits | checked against the Official Journal, [R152](https://eur-lex.europa.eu/eli/reg/2024/2497/oj) and [R131](https://eur-lex.europa.eu/eli/reg/2025/1329/oj) |
| Automated tests, one of which follows the numbers of the judge guide | 867 pass, and the storage tests also on a real TiDB |

## Tech stack

| Component | Purpose | License |
| --- | --- | --- |
| Atlassian Forge (`@forge/api`, `@forge/react`, `@forge/sql`) | Hosting, screens in Jira, storage, Rovo and MCP modules | Atlassian's own terms |
| TypeScript 5.9 | The whole app | Apache-2.0 |
| React 18 | UI Kit screens | MIT |
| pdf-lib 1.17 | The PDF dossier | MIT |
| Vitest 3, mysql2 3 and TiDB | Tests, also of the storage on a real database | MIT, MIT, Apache-2.0 |
| esbuild 0.28 | Builds the browser preview | MIT |

## Quick start

To use Warrant, [install it from the website](https://warrant.pallabdas.me/#install) and press **Load sample**. To see the rule without Jira, open the live link above or [`preview/index.html`](preview/README.md).

To work on the code you need Node.js 22.23+ or 24.22+ (see `.nvmrc`).

```bash
git clone https://github.com/PDGamerSG/warrant.git
cd warrant
npm install
npm run check          # types and all tests
```

### Checks

`scripts/verify.sh` runs what CI runs: types, all tests, the planted mistakes, and the storage tests on TiDB. The last part needs Docker.

### Deploy

```bash
npx forge login        # once, with an Atlassian API token
npx forge deploy
npx forge install
```

## Repository map

| Path | What it holds |
| --- | --- |
| `src/engine/` | The evidence rule, the tests of R152 and R131, the grid, merging a release. No Forge imports |
| `src/updates/` | Reading a change request, releases, workflow rules, the automation step, the daily check |
| `src/rovo/`, `skills/` | Answers for the agent and MCP, the agent prompt, the Rovo skill |
| `src/records/` | The R156 assessment, the PDF, the RXSWIN register |
| `src/frontend/`, `src/view/` | UI Kit screens and what they show |
| `src/db/`, `src/jira/` | Forge SQL storage and the Jira client |
| `test/reference/` | The second implementation of the rule and the scenario generator |
| `preview/` | The website, with the app's own rule running in the browser |

## Documentation

- [Judge guide](JUDGES.md): the five criteria, and a path through the app with what you should see.
- [Claims](CLAIMS.md): every number and where to check it.
- [Features](docs/features.md): everything Warrant does, with more screenshots.
- [Architecture](docs/architecture.md): parts, folders and decisions.
- [The evidence rule](docs/evidence-rule.md): when a test still counts, in words.
- [How well it reads a change request](docs/reading.md), [how well the agent answers](docs/agent-check.md), [a recorded agent session](docs/agent-session.md), [runs of real cars](docs/real-runs.md).
- [Recalls of emergency braking](docs/recalls.md): what software updates have broken, from public data.
- [How large it can get](docs/scale.md) and [what is stored](PRIVACY.md).

## Known limits

- Nobody outside the team has shown that the rule is right. Both implementations come from the same author and the same [written rule](docs/evidence-rule.md), and no homologation engineer has reviewed it yet.
- From about one change request in twenty, Warrant still reads a wrong value. The sentence always stands beside the answer, and a person confirms it.
- Only the performance tests of UN R152 and UN R131 are decided. The rest is named, and a person answers it.
- Warrant supports the reviewer's decision. It approves nothing.

[All limits](docs/limits.md).

## License

The source is public so that it can be reviewed. All rights reserved. Third-party packages keep their own licenses.
