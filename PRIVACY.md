# Privacy

What Warrant stores, where, and for how long. Last changed 21 December 2026.

## Where data is kept

Warrant runs on Atlassian Forge. Everything it stores is in Forge SQL for your Jira site, hosted by Atlassian in the same location as that site. The app calls no outside service and has no server, analytics or advertising. Only the app can read and write your database. The developer sees its table structure and query performance in Atlassian's developer console.

Warrant also creates Jira work items when you ask it to. Those belong to your Jira site like any other.

## What is stored

- **Approvals you set up:** the vehicle variant, the test plan, the software values, the test runs and the names you give in `declared_by`, and the account ID of the person who set it up.
- **Assumptions and statements about versions:** the range or the versions, the cases, the basis, and the account IDs of the people who added or withdrew them.
- **The pace of a team:** how many runs it drives in a day and how many working days follow, for each approval.
- **Software updates and revisions:** the changed values, the build, the Jira work item, and the Atlassian account ID of the person who saved each revision.
- **Test results and resolutions:** the rows and notes people enter, and the account ID of the person who recorded a resolution.
- **Assessments:** the answers, the evidence behind them, and the account ID of the person who saved them.
- **Second signatures:** the decision, the remark, the time and the account ID of the person who signed.
- **A log of actions:** what was done, when, and by which account ID.

Apart from names you type yourself, such as in `declared_by`, Warrant does not store names, email addresses or profile pictures. Where a page shows a name, Jira supplies it at that moment. Please do not type personal details into notes; Warrant keeps notes as entered.

## What it may read and write in Jira

Warrant asks for three permissions. With `report:personal-data` it tells Atlassian which account IDs it keeps; see below. With `read:jira-work` and `write:jira-work` it works in Jira. It reads and changes work items as the person using it, within that person's permissions. When someone asks for it, Warrant lists the text files attached to an update and its re-test tasks and reads the one they pick. When the Warrant panel is shown on a work item that Warrant does not track, it reads the title and the description, and the comments too if they name a value or component of an approval. It keeps none of this. When someone opens *Assess braking tests* on a work item, names one on the Warrant page or asks the agent about it, Warrant reads its title, description and comments to find the change. It keeps neither, until someone has it tracked: then it keeps the title and the values. When someone opens *All updates*, or asks the agent for the list of updates or about a release, Warrant searches the spaces of their updates for open work items that name a value or component of an approval, and for work items with a fix version that is not released yet. It reads their titles, descriptions, comments and fix versions, shows what it found, and keeps nothing. It attaches a lab sheet, a saved assessment or its dossier only when someone presses the button. It comments on a change request only when someone agrees to it in Rovo, or when a Jira admin has added Warrant's step to an automation rule; the rule runs as the user of its connection. For such a comment it keeps a short fingerprint in a property of the work item, so that it does not write the same one twice. The assessment file contains the account IDs of the people who saved it and who approved the assumptions behind it. The dossier contains none. Two things run as the app: a check that tells a deleted work item from one the person may not see, and a daily check, which reads the fix versions of the updates' work items and comments there when an assumption behind an update ends or is about to, or when a planned release leaves too little time for its test runs. Such a comment names no other work item.

## Closed accounts

Every seven days Warrant reports the account IDs it keeps to Atlassian, as Atlassian requires, and nothing else with them. When Atlassian answers that an account was closed, Warrant erases its ID everywhere in its database and shows "Closed account" instead. Saved assessments then get a new digest, and Warrant shows the day and the digest before it. Comments and files already in Jira stay as they are, and so do names that people typed.

## Rovo

If your site has Rovo and you ask the Warrant agent a question, Atlassian's Rovo processes your question and the app's answer under Atlassian's terms. The app itself calls no language model.

## Technical logs

When something fails, the error message goes to the app's Forge log. The developer can read that log to fix the problem. It can contain the text of a Jira error.

## Deleting data

- **Start over with a fresh sample** deletes the sample's updates, revisions, results, resolutions, assumptions, task records and assessments. Approvals you set up, the Jira work items and the log of actions stay.
- **An approval you set up** cannot be deleted on its own yet. Uninstalling removes it.
- **Uninstalling** removes Warrant's access to everything it stored. Atlassian deletes it after its [retention period](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/), currently 28 days. Jira work items stay until you delete them.

## Questions

Open an issue at [github.com/PDGamerSG/warrant/issues](https://github.com/PDGamerSG/warrant/issues). Issues are public, so leave out anything confidential.
