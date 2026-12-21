# Try the rule without Jira

[`index.html`](index.html) is one file. Download it ([direct link](https://raw.githubusercontent.com/PDGamerSG/warrant/main/preview/index.html), then save the page as `index.html`) and open it in a browser. After cloning the repository, open `preview/index.html`.

![The preview: two sliders, and what each change costs alone and together](../docs/images/preview.png)

- **Two sliders,** one for each update, and what is left when both ship in one car.
- **A text field** that reads a change request with the app's own reader. Try to mislead it.
- **The grid:** every test at every value.

It runs the app's own code from `src/`: the evidence rule, the reader and the grid, on the same fictional sample as in Jira. It asks for nothing from outside and stores nothing. What needs Jira is missing: the panel, the agent, releases, tasks, assessments and your own approval.

`npm run build:preview` builds the file again. A test fails when it is out of date.
