# Privacy

What Warrant stores, where, and for how long. Last changed 19 December 2026.

## Where data is kept

Warrant runs on Atlassian Forge. Everything it stores is in Forge SQL for your Jira site, hosted by Atlassian in the same location as that site. The app calls no outside service and has no server, analytics or advertising. Only the app can read and write your database. The developer sees its table structure and query performance in Atlassian's developer console.

Warrant also creates Jira work items when you ask it to. Those belong to your Jira site like any other.

## What is stored

- **Software updates and revisions:** the changed values, the build, the Jira work item, and the Atlassian account ID of the person who saved each revision.
- **Test results and resolutions:** the rows and notes people enter, and the account ID of the person who recorded a resolution.
- **Assessments:** the answers, the evidence behind them, and the account ID of the person who saved them.
- **A log of actions:** what was done, when, and by which account ID.

Warrant does not store names, email addresses or profile pictures. Where a page shows a name, Jira supplies it at that moment. Please do not type personal details into notes; Warrant keeps notes as entered.

## What it may read and write in Jira

Warrant asks for `read:jira-work` and `write:jira-work`. It reads and changes work items as the person using it, within that person's permissions. One check runs as the app, to tell a deleted work item from one the person may not see.

## Rovo

If your site has Rovo and you ask the Warrant agent a question, Atlassian's Rovo processes your question and the app's answer under Atlassian's terms. The app itself calls no language model.

## Technical logs

When something fails, the error message goes to the app's Forge log. The developer can read that log to fix the problem. It can contain the text of a Jira error.

## Deleting data

- **Start over with a fresh sample** deletes updates, revisions, results, resolutions, task records and assessments. The Jira work items and the log of actions stay.
- **Uninstalling** removes Warrant's access to everything it stored. Atlassian deletes it after its [retention period](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/), currently 28 days. Jira work items stay until you delete them.

## Questions

Open an issue at [github.com/PDGamerSG/warrant/issues](https://github.com/PDGamerSG/warrant/issues). Issues are public, so leave out anything confidential.
