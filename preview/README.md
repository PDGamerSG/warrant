# Try the rule without Jira

**[warrant.pallabdas.me](https://warrant.pallabdas.me)** · [the same file from this repository](https://htmlpreview.github.io/?https://github.com/PDGamerSG/warrant/blob/main/preview/index.html)

It is one file, [`index.html`](index.html), and also works without a network: clone the repository and open `preview/index.html`.

![The preview after three buttons: 5 and 10 of 10 tests still count alone, none in one car, and Jira refuses to close the update](../docs/images/preview.png)

- **Three buttons.** Two teams each change one number, and then somebody tries to close the release. The refusal has the words of the app's own workflow rule.
- **A road, to scale.** It shows what "1.1 s before impact" means at 40 km/h. It is a drawing, and no answer uses it.
- **Two sliders,** one for each update, and what is left when both ship in one car.
- **A text field** that reads a change request with the app's own reader. Try to mislead it.
- **The grid:** every test at every value.
- **Real cars.** 129 runs from US government reports, and whether Warrant would have asked if this software was on the car. It shows the runs it would have missed, too.

It runs the app's own code from `src/`: the evidence rule, the reader, the grid and the question about the software. The approval is the same fictional sample as in Jira; the runs of the five real cars come from [`test/evidence/real-runs.csv`](../test/evidence/real-runs.csv). It asks for nothing from outside and stores nothing; the headers in [`vercel.json`](vercel.json) forbid it to. What needs Jira is missing: the panel, the agent, releases, tasks, assessments and your own approval.

`npm run build:preview` builds the file again. A test fails when it is out of date. `vercel deploy --prod` in this folder puts it online.
