# Warrant

**Which braking tests still count after this software change?**

![Two updates that are fine alone lose every test in one release](docs/images/one-release.png)

Two teams each change one number in a car's emergency braking. Alone, 5 of 10 and 10 of 10 approval tests still count. In one car, none does. No limit was crossed: no test has ever seen both changes.

Warrant finds this in Jira, before the car ships. It says for every software change which approval tests still count, which must be driven again, and why.

**[Judge guide](JUDGES.md)**, four minutes for the main idea · **[Try the rule without Jira](preview/README.md)** · [Every claim and its check](CLAIMS.md) · [Everything it does](docs/features.md)

Built on Atlassian Forge for Codegeist 2026, Apps for Specialized Industries.

## Who needs this

The homologation engineer: the person at a carmaker who answers to the authority for the approval. UN Regulation 156 makes the manufacturer assess, for every software update, whether "test results no longer cover the vehicle" (7.1.1.9 b). In November 2026 the Dutch authority had to decide this for a driver assistance system already on the road, and [found that the approval still holds](https://www.rdw.nl/en/news/2026/rdw-approves-changes-to-tesla-driver-assistance-system).

- **It comes up often.** By our count of [public recall data](https://data.transportation.gov/resource/6axg-epim), 179 of 891 US vehicle recalls in 2025 were fixed with software. In 2020 it was 64 of 782.
- **It is not cheap.** One published estimate puts a full UN R152 test programme at [four working days and €24,000](https://www.mdpi.com/2673-7590/6/1/1).
- **Both mistakes hurt.** Drive everything again and you pay for tests you had. Drive too little and the approval rests on tests of a different car.

## What it does

**1. It answers on the change request itself.** The Warrant panel on a Jira work item reads the change from its text, quotes the sentence, and shows which tests still count and which other update it cannot ship with. Nobody has to open anything. If something in the text speaks against the value, it asks instead.

![The panel on a change request: all 10 tests still count, but in one car with another update none does](docs/images/panel.png)

**2. It shows every test at every value.** A row for each test, a column for each value, and the runs each cell would cost. The grid is exact, not sampled. Every row names the lab reports behind it.

![The answer for one changed number: 5 of 10 tests still count, and a grid shows what every other value would cost](docs/images/answer.png)

**3. It watches the release.** Every fix version planned in Jira is decided as one car would get it, with the days on the test track and the last day to start driving. A workflow rule lets Jira refuse to close an update while tests are open.

![Change requests nobody has assessed, and the releases planned in Jira, each with its answer](docs/images/jira-work.png)

**4. It does the work that follows.** It creates one Jira task for each open test, reads the lab's own results table, and asks when a run looks as if the car never got the new software. At the end stand the UN R156 assessment, a second person's signature, and a PDF for the test authority.

It covers the emergency-braking tests of UN R152 (cars and vans) and UN R131 (trucks and buses). You set up your own approval from two pasted tables. [The full list](docs/features.md).

## A Rovo agent you can assign work to

Set the assignee of a change request to **Warrant**. It reads the work item, works out the answer and reports back in the same place, as a session you can continue. The skill and the nine reading tools are also there for other agents, through `rovo:mcp`.

![A change request assigned to the agent: its session beside the Warrant panel](docs/images/assigned.png)

- **The rules compute, the agent explains.** Page, panel, comment and agent all call the same function, so they cannot disagree.
- **It writes nothing without a yes.** The app accepts only the exact list or change that its own preview showed.
- **It never says that a release may ship.** It says which runs are missing. A person decides.

We asked it [twelve fixed questions and gave it eight work items](docs/agent-check.md), one with an order hidden in its text. The document shows every answer, also the wrong ones.

## How far you can trust the answer

| Check | Result |
|---|---|
| A second implementation of the rule, compared on [20,000 random scenarios](test/reference) | 0 disagreements |
| [Mistakes planted](scripts/seeded-mistakes.mjs) in the engine, one at a time | 31 of 31 caught |
| Change requests written without sight of the reader, [first run on each set](docs/reading.md) | a wrong value in 12 of 60, 6 of 80, 5 of 100 and 5 of 100 |
| The wrong-software question, asked of [1,212 published runs of nine real cars](docs/real-runs.md) | for the start of braking, wrong in about 1 of 7. The first version was wrong in almost 1 of 2, so we changed it |
| Speeds, tolerances and limits | checked against the Official Journal, [R152](https://eur-lex.europa.eu/eli/reg/2024/2497/oj) and [R131](https://eur-lex.europa.eu/eli/reg/2025/1329/oj) |
| Automated tests, one of which walks through the judge guide | 843 pass, and the storage tests also on a real TiDB |

Because one request in twenty is still misread, the sentence always stands beside the answer and a person confirms it.

**What this does not show.** Both implementations come from the same author and the same [written rule](docs/evidence-rule.md): the code follows the rule, but nobody has shown that the rule is right. No homologation engineer has reviewed it yet. The sample approval and its runs are fictional and labelled SAMPLE. Warrant supports the reviewer's decision; it approves nothing. [All limits](docs/limits.md).

## How it is built

One pure TypeScript function holds the evidence rule. Everything else asks it.

```mermaid
flowchart LR
  Jira[Panel, page and action in Jira] --> Engine
  Rule[Automation step and workflow rules] --> Engine
  Agent[Rovo agent, skill and MCP tools] --> Engine
  Daily[Daily check] --> Engine
  Engine[Evidence engine<br/>pure TypeScript] --> SQL[(Forge SQL)]
  Engine -- as the signed-in user --> Issues[(Jira work items)]
```

- **Jira's permissions are Warrant's permissions.** Whoever cannot open the work item does not learn that the update exists, from the page or from the agent.
- **No data leaves Atlassian.** No outside calls, and no model calls in the app's own code. [PRIVACY.md](PRIVACY.md) lists what is stored.
- **Nothing is created twice,** also when Jira's answer is lost, and nobody can save over a newer version.

[Architecture, folders and decisions](docs/architecture.md) · [how large it can get](docs/scale.md)

## Development

Node.js 22.23+ or 24.22+ (see `.nvmrc`).

```bash
npm install
npm run check          # types and all tests
npx forge login        # once, with an Atlassian API token
npx forge deploy
npx forge install
```

The source is public so that it can be reviewed. All rights reserved.
