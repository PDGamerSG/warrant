# How Warrant is built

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
  Widget[Gadget and widget on dashboards] --> Resolvers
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
- **Built for thousands of updates.** What belongs to an approval is read once for all of its updates, heavy comparisons follow the answer, and queries are spread to stay under Forge's limit. [Numbers](scale.md).
- **A fingerprint outside the file.** A saved assessment can be attached as a file. Its SHA-256 goes into a comment beside it, because a fingerprint inside a file proves nothing about that file. [`verify-assessment.mjs`](../scripts/verify-assessment.mjs) compares the two without Warrant.
- **No data leaves Atlassian.** There are no external calls and no model calls in the app's own code. Scopes: `read:jira-work`, `write:jira-work`, and `report:personal-data` to report the stored account IDs to Atlassian and erase closed ones. [PRIVACY.md](../PRIVACY.md) lists what is stored.
