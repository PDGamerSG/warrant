# The website, with the rule in it

**[warrant.pallabdas.me](https://warrant.pallabdas.me)**

Try the rule without Jira, see the app in Jira, and install it. The page also works without a network: clone the repository and open `preview/index.html`.

![The website after three buttons: 5 and 10 of 10 tests still count alone, none in one car, and Jira refuses to close the update](../docs/images/preview.png)

- **Three buttons.** Two teams each change one number, and then somebody tries to close the release. The refusal has the words of the app's own workflow rule.
- **A road, to scale.** It shows what "1.1 s before impact" means at 40 km/h. It is a drawing, and no answer uses it.
- **Two sliders,** one for each update, and what is left when both ship in one car.
- **The app in Jira,** in six screens, from the change request to the dossier.
- **Why 5 plus 10 makes 0,** and how every screen asks the same function.
- **A text field** that reads a change request with the app's own reader. Try to mislead it.
- **The grid:** every test at every value.
- **Real cars.** 129 runs from US government reports, and whether Warrant would have asked if this software was on the car. It shows the runs it would have missed, too.
- **What we checked,** what went wrong, and what Warrant does not do.
- **The work, from the request to the dossier:** who meets Warrant where.
- **A path for judges,** and four steps to install the app.

It runs the app's own code from `src/`: the evidence rule, the reader, the grid and the question about the software. The approval is the same fictional sample as in Jira; the runs of the five real cars come from [`test/evidence/real-runs.csv`](../test/evidence/real-runs.csv). It asks for nothing from other sites and stores nothing; the headers in [`vercel.json`](vercel.json) forbid it to.

## Files

| Path | What it holds |
| --- | --- |
| `page.html` | The page and the parts that run the app's code |
| `parts/` | The other parts, and the style of each |
| `main.ts`, `real-runs.ts` | The rule, the reader and the drawing in the browser |
| `assets/` | Pictures, and the typeface Schibsted Grotesk (SIL Open Font License) |
| `index.html` | All of it in one file. Built, never edited by hand |

`npm run build:preview` builds `index.html` again. A test fails when it is out of date.

`vercel deploy --prod` in this folder puts it online. The button **Install Warrant** leads to `/install`, which forwards to Atlassian's installation page. That address is signed, so it is not in this repository: it is set as a redirect in the configuration used for the deployment (`--local-config`).

The section with the film appears once `FILM` in `scripts/build-preview.mjs` holds its address.
