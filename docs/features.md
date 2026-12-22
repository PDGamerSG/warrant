# Everything Warrant does

The short version is in the [README](../README.md).

**Starts where the change is**

- **Reads a change request you already have.** On any Jira work item, *Assess braking tests* finds "change the warning lead time from 2.0 s to 2.2 s" in its text, quotes the sentence and shows the answer. It takes a value only when nothing else in the title, the text or the comments speaks against it; otherwise it asks. [Tested on requests it had never met](reading.md), it still took a wrong value in about one of twenty, so the sentence always stands beside the answer and a person confirms. One more press makes that work item the tracked update.
- **Answers on the work item itself.** The Warrant panel on a change request shows how many tests still count, the sentence it was read from and the updates it cannot ship with, before anybody has opened Warrant. Where something is unclear, it shows the question. Once the change is tracked, the panel shows its open tests and the same warning. **Ask the Warrant agent** opens Rovo beside it and asks the question for you.
- **Finds the ones nobody assessed.** Warrant looks through the open work items for texts that name a value of your approval, and lists each with its answer.
- **Answers by itself.** As a step in a Jira automation rule, it comments on a new change request: which tests still count, what it read, or which value is missing. Where a text only comes close to emergency braking, such as new camera software, it asks a person to look. Work items that have nothing to do with braking get no comment.
- **Works out every performance test:** still counts, still counts by a named assumption, needs new runs, or on hold. Each row names the lab reports and the reason. All 44 tests of UN R152 are modeled, for passenger cars and vans, and the performance tests of UN R131, for trucks and buses. One rule decides both.
- **Shows every test at every value.** A grid with the tests down and the values across, and the runs each cell would cost. Drag the value or press a column. The grid covers the whole range exactly, not by sampling.

![The answer for one changed number: 5 of 10 tests still count, and a grid shows what every other value would cost](images/answer.png)

![Change requests nobody has assessed, and the releases planned in Jira, each with its answer](images/jira-work.png)

![A change request in Jira: the Warrant panel says that all 10 tests still count but none in one car with U-102, and the agent answers beside it](images/panel.png)

**Finds what a single answer hides**

- **Several updates in one release.** Two updates can each leave the tests alone and still cost all of them together, because each new value was accepted only with the other one unchanged, and no run was driven with both. Warrant warns beside each update, works out any release you pick, and decides every fix version planned in Jira as one car would get it.
- **The same change on every vehicle.** A value that is fine on the car can cost 44 runs on the van. Every other approval gets its own answer, or a line that says it has no such value.
- **What it does not decide.** False reactions, failure warning, switching off, and every other regulation the changed software also serves. They stand under each answer, and the assessment asks for a person's answer and the document behind it, so that "all tests still count" never reads as "nothing left to do".

![Two updates that are fine alone lose every test in one release](images/one-release.png)

**Does the work that follows**

- **Creates re-test tasks in Jira** when the reviewer confirms them, plans the test track, hands the lab a sheet and reads the filled one back from the work item.
- **Takes the lab's own table.** Columns are matched by name, m/s becomes km/h, OK becomes pass. A person checks the match, and Warrant checks every row.
- **Asks when a run was driven on the wrong software.** A lab can record when braking began and when the warning came. If that fits the approved software better than the new one the row names, Warrant adds nothing until a person confirms what was on the car. [Tried on 1,212 runs of real cars](real-runs.md).
- **Treats a failure as a failure.** A failed run holds its test, also when it lies inside an assumption. Once a run on the new values has failed, no assumption can carry the test; it needs two runs of its own.
- **Counts days, not only runs.** Enter how many runs your team drives in a day, and Warrant shows days on the track. For a release with a date in Jira it gives the last day to start, and says when that day has passed.
- **Shows what would save runs:** one study over the changed value, the tests it would have to cover and the runs it saves.
- **Saves the assessment** UN R156 asks for: scope, evidence, notification and authority status, with the full configuration before and after. It shows as out of date as soon as the update, the evidence or an assumption changes.
- **Asks a second person.** Someone other than the author signs the assessment or objects to it. A stricter workflow rule waits for that signature.
- **Makes the dossier for the Technical Service:** a PDF, on the work item or to save, with the change, all software that influences braking, the reports behind every test, the assumptions, every failed run and its cause, and what was not decided.
- **Moves on with the approval.** Once an extension is recorded as granted, new updates start from that software. Runs are still compared with the software they were driven on, so a chain of small steps never adds up unseen.
- **Keeps the braking part of the RXSWIN register** (UN R156 7.1.2.3): the software behind every identification number, before and after each update.

![Braking began when the approved software would brake, so Warrant asks which software was on the car](images/wrong-software.png)

![A lab's own table: columns matched by name, units converted](images/lab-table.png)

**Fits the team**

- **Works on your own approval.** Paste two tables, the approved software values and the approval runs. Warrant checks every row before it stores anything. A bundled sample shows the whole flow without any data.
- **Lives with version numbers.** Nearly every update raises the controller's version, and that alone would cost every test. An engineer can state, by name and with a basis, that nothing else in braking changed. The answer, the assessment and the dossier say that they rest on it.
- **Keeps assumptions honest.** Each has an author, a basis, named tests and, if you want, a last valid day. It can be withdrawn but not edited, and before that Warrant names every update that rests on it and the runs it would cost.
- **Takes assigned work.** Set the assignee of a change request to the Warrant agent. It starts by itself and leaves its answer under *Agent sessions* on the work item.
- **Answers and acts in Rovo.** "Which braking tests does the change in this work item affect?" The rules compute the answer; the agent phrases it. It can also track the change, leave its answer on the work item and create the re-test tasks. For each it needs a code that only its own preview gives out, and Rovo shows its review card, with everything that will be written on it. [A recorded session](agent-session.md) shows both, and [twelve fixed questions and eight assigned work items](agent-check.md) show how well it answers.

![A change request assigned to the agent: its session beside the Warrant panel](images/assigned.png)

![The agent names the last day to start driving, and what an unassessed change does to it](images/agent-release.png)

- **Watches the work:** an overview; the planned releases and every update on a Jira dashboard, classic or new; a history; workflow rules that stop Jira from closing an update with open tests or without a second signature; and a daily check that comments when an assumption is about to end, or when a release in Jira is running out of time for its runs.

![A Jira dashboard with Warrant's gadget: release 2027.01 keeps 5 of 10 tests, and none once TD-38 is in it](images/dashboard.png)

Warrant supports the reviewer's decision. It does not certify or approve anything, and the approval authority may ask for more tests (R152 7.1.2).
