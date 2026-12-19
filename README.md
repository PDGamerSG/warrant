# Warrant

**Which braking tests still count after this software change?**

A carmaker changes one number in the emergency-braking software: brake 1.1 s before impact instead of 1.2 s. The car was approved on twenty test-track runs driven with the old number. Which of them still count?

UN R156 makes the manufacturer assess, for every software update, whether "test results no longer cover the vehicle" (paragraph 7.1.1.9 b; 7.1.1.10 b in its 01 series). India's braking standard AIS-185 says what should follow: new tests "for only those parameters which are affected" (9.2). Getting it wrong is costly. In 2025 a US recall of 11,469 cars went back to the software of their brake control module ([NHTSA 25V-392](https://static.nhtsa.gov/odi/rcl/2025/RCLRPT-25V392-9331.pdf)).

Warrant gives the answer in Jira, case by case, with the runs behind it. Then it creates the re-tests the answer calls for.

Built on Atlassian Forge for Codegeist 2026, Apps for Specialized Industries. Judges: start with [JUDGES.md](JUDGES.md).

## What it does

- **Decides ten UN R152 cases** for a software update: keeps evidence, keeps it by a named assumption, needs new runs, or on hold. Each row names the lab reports and the reason.
- **Moves the value live.** Drag the brake threshold and watch which cases keep their evidence and how many new runs each value costs. The chart covers the whole range exactly, not by sampling.
- **Assesses any change**, not only the sample's: other braking values, several at once, or a new controller version.
- **Treats a failure as a failure.** A failed run holds its case, also when it lies inside an assumption. Once a run on the new values has failed, no assumption can carry the case; it needs two runs of its own.
- **Creates re-test tasks in Jira** when the reviewer confirms them. A later revision reuses the open task instead of making a second one.
- **Saves the R156 assessment:** scope, evidence, notification and authority status, with the full configuration before and after. It shows as out of date as soon as the update or the evidence changes, and any edit after saving shows.
- **Answers and acts in Rovo.** "What happens to U-102 if the brake threshold is 0.9 s?" The rules compute the answer; the agent phrases it. It can also create the re-test tasks: it lists them, asks, and the app accepts only the code of that list.

Warrant supports the reviewer's decision. It does not certify or approve anything, and the approval authority may ask for more tests (R152 7.1.2).

## How far you can trust the answer

| Check | Result | Run it |
|---|---|---|
| Automated tests | 282 pass | `npm test` |
| Second implementation of the rule, compared on 10,000 random scenarios (100,000 case decisions) | 0 disagreements | `npx vitest run test/reference` |
| Mistakes planted in the engine, one at a time | 16 of 16 caught by that comparison | `npm run check:mistakes` |
| Speeds, tolerances, conditions and impact limits | checked against OJ L 2024/2497 on 19 December 2026 | [`regulation.ts`](src/engine/regulation.ts) |

About 89% of the random decisions are cases without usable evidence. The other 10,600 or so cover every state and every reason. Both implementations come from the same author and the same [written rule](docs/evidence-rule.md), so this shows that the code follows the rule. It does not show that the rule is right. No homologation engineer has reviewed it yet.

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
| `src/records/` | The R156 assessment: snapshot, digest, supersession |
| `src/rovo/` | Answers for the agent, the skill and MCP, and the agent prompt |
| `src/updates/`, `src/evidence/`, `src/tasks/` | New updates, revisions, starting over, pasted results and resolutions, re-test tasks |
| `src/jira/` | Preflight, exactly-once issue creation, the Jira client |
| `src/db/`, `src/setup/` | Forge SQL schema and store, setup with retry |
| `src/view/`, `src/frontend/` | View models and UI Kit pages |
| `skills/assess-update-evidence/` | The Rovo skill |
| `test/reference/` | The second implementation and the scenario generator |

Decisions worth knowing:

- **Jira's permissions are Warrant's permissions.** Whoever can open the update's issue sees the review. Whoever can edit it is the reviewer. Jira calls run as the signed-in user; one check runs as the app, to tell a deleted work item from one you may not see. An agent answer for a hidden update reads the same as for one that does not exist.
- **No duplicate issues.** Each issue Warrant creates has an operation record written first and a marker set in the same request. If Jira's response is lost, Warrant looks for the marker before it tries again.
- **No stale decisions.** A revision, a task confirmation and an assessment each name the version they were based on. The database rejects them if something newer exists.
- **No data leaves Atlassian.** There are no external calls and no model calls in the app's own code. Scopes: `read:jira-work` and `write:jira-work`. [PRIVACY.md](PRIVACY.md) lists what is stored.

## Limits

- The app works on a bundled sample approval with its twenty runs. You can add updates, results and decisions. Loading your own approval is not built.
- Ten car-to-car cases for passenger cars are modeled. Pedestrian and bicycle tests, false reactions, vans and other regulations are not. See [what the rule leaves out](docs/evidence-rule.md#what-it-leaves-out).
- The sample approval was granted to R152 02 series, Supplement 3. Later supplements are not modeled. Supplement 4 allows validated simulation for some tests, so the Technical Service may accept fewer driven runs than Warrant counts.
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
