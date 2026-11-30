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
| `src/db/migrations.ts` | Forge SQL schema, one idempotent DDL statement per migration |
| `src/setup/` | Queue-driven schema setup with retry |
| `src/resolvers/` | Resolver functions for the UI |
| `src/frontend/` | UI Kit project page |
| `test/` | Release tests for the engine, schema checks |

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

Day 1 of the build: engine core with release tests, schema, setup flow and the project page.
