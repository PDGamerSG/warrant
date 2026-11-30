# Warrant

**Which braking tests still count after this software change?**

Warrant is a Forge app for Jira and Rovo. When a vehicle software update changes a calibration or a component, it
decides, case by case, which UN R152 emergency-braking approval tests still support the new build and which cases need
new evidence. The result feeds the manufacturer's UN R156 update assessment.

Built for Codegeist 2026, Apps for Specialized Industries.

## How it decides

For each modeled R152 case (M1, car-to-car, 02 series Supplement 3, OJ L 2024/2497), the engine:

1. Keeps only **compatible evidence**: the approval's vehicle variant and test-plan revision, a build in the approval
   baseline lineage, and a measured setup inside the case's test conditions.
2. Puts the case **on hold** if a run with the same influencing inputs failed any check and has no documented
   resolution.
3. **Carries the case forward** on an accepted pair (two passing runs, or one eligible Technical Service report) with
   no differences in anything that influences AEB.
4. Otherwise **carries it forward under an assumption** only when exactly one parameter differs and one active,
   scoped equivalence assumption covers both values. Assumptions never combine.
5. Otherwise the case **needs evidence**, with the first failing reason.

Evidence a viewer cannot read gates the whole case, so a hidden failure never leaves an older pass on display.
Parameters and components with no declared influence count as influencing everything.

The ten modeled cases and the impact-speed table live in [`src/engine/regulation.ts`](src/engine/regulation.ts).
Warrant supports the reviewer's decision; it does not certify or approve anything.

## Layout

| Path | What it holds |
|---|---|
| `src/engine/` | Pure, deterministic evidence engine and the R152 case matrix |
| `src/sample/` | Fictional sample approval (every result labelled SAMPLE) and the sample loader |
| `src/evidence/` | Paste-a-result import and failed-run resolutions |
| `src/updates/` | Stored update revisions: review and compare-and-set save |
| `src/tasks/` | Re-test tasks on reviewer confirmation |
| `src/jira/` | Preflight, exactly-once issue creation, issue bodies, Forge Jira client |
| `src/store/` | Storage interface used by the logic above |
| `src/view/` | View models for the project page and evidence drawer, and request validation |
| `src/db/` | Forge SQL schema (one idempotent DDL statement per migration) and the SQL store |
| `src/setup/` | Queue-driven schema setup with retry |
| `src/resolvers/` | Resolver functions for the UI |
| `src/frontend/` | UI Kit project page |
| `test/` | Release tests for the engine, schema checks |

## Jira issues and tasks

- **Preflight:** before creating anything, Warrant shows the project and issue type it will use and the required
  fields it found, and stops if Jira requires a field it cannot fill.
- **Exactly once:** every issue Warrant creates has an operation record written before the Jira call and a creation
  marker (issue property `warrant-op`) set in the same request. After a lost response, Warrant searches the marker
  first; while the search cannot yet rule out an earlier create, the item shows *Pending resolution* and nothing is
  created twice.
- **Revisions:** saving an edit creates the next revision. The unique (update, revision) key is the compare-and-set,
  so a save or a task confirmation based on an older revision is rejected.
- **Re-test tasks:** created only for the cases the reviewer confirms. A later revision reuses the open task and
  comments the new target; a task the revision no longer needs is marked and commented, never deleted. Closing a task
  changes nothing; only accepted evidence changes a case.
- Jira calls run as the signed-in user, so Jira's own permissions apply.

## Evidence drawer and pasted results

- **Evidence drawer:** every case row has a *Details* button. The drawer lists the runs and reports behind the state
  (the ones that hold or support the case first), the result of each check with the measured impact speed against its
  limit, the AEB values each run differs in from the new build, the assumption used, and the resolution history.
  Evidence set aside before the checks is listed with its reason. A case the viewer cannot fully read shows nothing.
- **Paste a result:** one row with its header, as CSV or tab-separated values. Warrant checks the format and ranges
  and takes the parameter snapshot from the named build; the engine then decides whether the run counts. The run id
  comes from the lab reference, so pasting the same row twice changes nothing.
- **Failed runs and resolutions:** a failed run on the new build's AEB inputs puts the case *On hold*, even when older
  passes exist. The drawer shows the R152 6.10 third-attempt rule and a form to record a resolution (test-setup fault
  or accepted explanation, with the root cause). Resolutions are append-only; once one is recorded the case is decided
  on the remaining runs, which must still include an accepted pair.

## Development

Requires Node.js 22.23+ or 24.22+ (see `.nvmrc`) and the Forge CLI (installed as a dev dependency).

```bash
npm install
npm run check        # typecheck and tests
npx forge login      # once, with an Atlassian API token
npx forge register   # once, creates the app in your developer console
npx forge deploy
npx forge install    # pick your Jira site
```

After install, open any Jira project and choose **Warrant** in the project navigation. The setup card shows the
database status and offers a retry if setup has not finished.

## Status

- Engine core with release tests, R152 case matrix, Forge SQL schema and setup flow.
- Project page: setup card with preflight and sample loader, software update review with draft preview and saved
  revisions, re-test task confirmation, evidence drawer, pasted results, and the modeled case table.
- Sample updates U-101 and U-102 load as Jira issues; the approval, cases and baseline runs come from the bundled
  sample. Pasted runs and resolutions are stored in Forge SQL.
- Evidence drawer per case, paste-a-result import and failed-run resolutions.
- Next: the assessment record, the issue panel, the reviewer role and the Rovo agent.
