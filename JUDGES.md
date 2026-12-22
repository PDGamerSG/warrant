# Judge guide

**One minute, nothing to install:** [open the preview in your browser](https://warrant.pallabdas.me). Press its three buttons. One change costs half the tests, another costs none, in one car they cost all of them, and Jira refuses to close the update.

**Four minutes:** parts 1 to 4, in your own Jira Cloud site. **The rest,** parts 5 to 8, follows what a team does next. [Install it from the website](https://warrant.pallabdas.me/#install); the link is in the Devpost submission too. All test results in the app are fictional and labelled SAMPLE. [`test/judge-path.test.ts`](test/judge-path.test.ts) follows the numbers below.

| Criterion | Look here in the app | Evidence in this repository |
|---|---|---|
| Technological implementation | Part 7: assign a work item to the agent. It gives the numbers of the page, because both ask the same function | [A second implementation](test/reference), [31 planted mistakes](scripts/seeded-mistakes.mjs), [architecture](docs/architecture.md) |
| Design | Part 4, step 2: the answer is on the work item before anybody opens the app | [Pictures of the main screens](docs/features.md) |
| Potential impact | Part 2: 9 new runs instead of 20 | [Real recalls](docs/recalls.md): three software updates that broke emergency braking. [CLAIMS.md](CLAIMS.md): what a test programme costs |
| Innovation | Part 4: two updates that are fine alone lose every test in one car | [The evidence rule](docs/evidence-rule.md) |
| Presentation | The [browser preview](https://warrant.pallabdas.me), then parts 1 to 4 | [What is not shown](docs/limits.md), [how often it misreads](docs/reading.md), [the agent's wrong answers](docs/agent-check.md) |

## 1. Set up (one minute)

1. Install Warrant. In Jira's sidebar choose **Apps**, then **Warrant**. A space for its work items is already chosen; pick another one if you like. Warrant is also a tab inside every space, sometimes under **More**. On a new site, create a space first.
2. Right after installing, the page gets its database ready and continues by itself. You can already try values meanwhile.
3. Press **Load sample**. Warrant creates three Jira work items: two software updates, and a change request nobody has looked at. A card then says what to try first.

## 2. The question (one minute)

The page opens on **U-102**: emergency braking starts 1.1 s before impact instead of 1.2 s, so later. The car was approved on 20 runs, two for each of ten tests.

**5 of 10 tests still count: drive 9 new runs, not 20.** At the pace that comes with the sample, a deliberately slow 6 runs a day, that is 2 days on the track instead of 4.

- *Stationary car, 60 km/h, fully loaded* **still counts**: two runs were driven at exactly 1.1 s.
- Four stationary tests count **by assumption** EQ-1: an engineer accepted 1.0 to 1.2 s for named tests.
- *Stationary car, 60 km/h, driver only* needs **one** more run; the regulation asks for two.
- The four moving-car tests need two each. EQ-1 does not name them.

Press **Details** on any row for the runs, each check with its measured value and limit, and the assumption. The **Help** tab explains the words.

## 3. Try other values (one minute)

The grid has a row for every test and a column for every value. A cell says what that test costs there: nothing (✓ or ≈), or the runs to drive (+1, +2).

1. Press the column **<1** or drag the slider to **0.9 s**. At once: **0 of 10**, **20** new runs. Nothing is saved.
2. Under **Value to change**, pick *Warning lead time* and try 2.2 s. Two values now differ from the tested ones, assumptions never combine, and no test counts. Remember that for the next part.

## 4. Start from a Jira work item (one minute)

1. Press **All updates**. Under **Change requests nobody has assessed** is the one from the sample, *Warn the driver earlier in city traffic*, with its answer. Warrant found it by the value it names. Any work item you write yourself is found the same way.
2. Open it. The **Warrant** panel on the right already gives the answer; in a narrow view Jira folds it under **Apps**. For more, choose **Assess braking tests** in its **•••** menu. Warrant quotes the sentence it read, and says that its answer is for all driving, not only for city traffic. Alone, **all 10 tests still count**. In one car with U-102, **0 of 10** do.
3. Press **Track … in Warrant**, then **Open U-103 in Warrant**. No second work item was created; the change request is now the update.
4. Press **Check a release with U-102**. Five tests count in each update alone and are lost when both ship together: **20** new runs.

If you give both work items the same fix version in Jira, **All updates** shows that release and decides it by itself. Give the version a release date and it also names the last day to start driving.

## 5. Let Jira do it (two minutes, needs a Jira admin)

**A comment without being asked.** In a space's settings, open the automation rules (Jira also calls them flows). Choose the trigger *Work item created* and the action *Assess braking tests and comment*. Jira asks once to connect Automation to Warrant. Now create a work item that says *Change the warning lead time from 2.0 s to 2.4 s*. The answer arrives as a comment. A text about emergency braking or camera software without a value gets a question, and other work items get none.

**A gate.**

1. In a team-managed space, open **Space settings**, **Work types**, **Task**, **Edit workflow**.
2. Select the arrow into **Done**. Under **Validate details**, add *Braking-test evidence is complete (Warrant)*. Press **Update workflow**.
3. Move the work item of U-102 to **Done**. Jira refuses: *Warrant: U-102 cannot move on. 5 tests are still open and 9 new runs are needed; no UN R156 assessment is saved.*

Work items that Warrant does not track always pass. A second rule, *… complete and signed by two people*, also waits for the second signature.

## 6. Act on it (three minutes)

1. Choose **U-102** again. Open **Re-test tasks** and press **Create 5 tasks**. They appear in Jira. Below them: one study that covers five tests could save all **9** runs, and the runs in track order. **Attach the sheet for the lab** puts a file on the update's work item; **Add results** can read it back from there once it is filled in.
2. Open **Add results** and press **Fill in a sample with the lab's own columns**. Warrant matches them by name, turns m/s into km/h and *OK* into *pass*. Press **Use these columns**, then **Add results**: *Stationary car, 60 km/h, driver only* now has its second run and **still counts**. **6 of 10**, **8** new runs.
3. Press **Fill in a sample from a car that was not updated** and add it. The row names the new software, but braking began 1.21 s before impact, as with the approved one. Warrant adds nothing and asks whether this software was on the car.
4. Fill in the sample failed run and add it: 12 km/h impact, limit 0. *Stationary car, 40 km/h, fully loaded* goes **on hold**, and the total rises to **10** new runs.
5. Open its **Details** and record the cause. The hold ends, but the test still needs two runs: a run on the new value failed, so the assumption no longer carries it.
6. Open **Assessment**, press **Fill in sample answers** and save. The sample leaves one check open on purpose, and the saved assessment says so. The card below offers the dossier for the Technical Service as a PDF, to save or to attach to the work item. You saved it, so Warrant asks for **someone else** to sign it. Then save another value: the assessment shows as out of date.
7. Open any of the created work items. The **Warrant** panel shows the state of the update or test.

To check that an assessment was not changed: **Attach as a file to verify** puts the file on the work item and its SHA-256 in a comment beside it. Then run `node scripts/verify-assessment.mjs U-102-A1.json <SHA-256 from the comment>`.

**Start over with a fresh sample** at the bottom of the page removes the updates, results and assessments Warrant stored. The Jira work items stay. Update numbers are never used twice, so the next change you track is then U-104 or later.

## 7. Ask Rovo

Needs Rovo on the site.

**Give it a work item.** Create one that says *Change the brake threshold from 1.2 s to 1.1 s* and set its assignee to **Warrant**. After about half a minute its answer waits under **Agent sessions** on the work item: 5 of 10 tests, 9 new runs. After part 6 it says 10, because the results you added there count here too. Press **Continue** to answer it.

**Or ask it.** Press **Ask the Warrant agent** on the page, or open the agent:

- Which braking tests still count for U-102, and why?
- Which change requests in Jira has nobody assessed yet?
- Can U-102 and U-103 ship in one release? You can also name a fix version.
- How could we avoid some of these runs?
- Create the re-test tasks for U-102.

With a change request open in Jira: *Which braking tests does the change in this work item affect?* It quotes the sentence, answers, and offers to track the work item or to leave the answer on it as a comment.

Before it writes anything, the agent shows what it would do and asks. Rovo then shows its own review card, and the app accepts only the code that its preview gave out for exactly that list or change.

The nine reading tools are also there for other agents through MCP. After installing they are switched off: an admin turns them on at admin.atlassian.com, **Apps > Connected apps > Warrant > Tools**.

## 8. Your own approval (two minutes)

The sample is one approval. Any other is set up from two tables.

1. Press **Approvals** at the top, then **Set up your own approval** and **Fill in an example van**. It is a fictional van with pedestrian and bicycle tests, whose crossing targets have a braking threshold of their own.
2. Press **Check**: **22 of 22** tests have a complete pair of runs, 44 runs read. Change any cell first if you want to see what a mistake does.
3. Press **Create approval**, then **Assess a change**. Set *Brake threshold, crossing* to **1.1**. The answer appears before you save: **10 of 22 tests still count: drive 24 new runs, not 44.** The car-to-car tests stay, because an engineer declared that this value is only read for crossing targets. The page names that engineer. Press **Create update** to keep it.
4. Now the same change on two vehicles: press **Assess another change**, choose the sample approval and set *Warning lead time* to **2.4**. On the car all 10 tests still count. On the van the same value costs **44** runs.

A truck works the same way, under UN R131 instead of UN R152: **Set up your own approval**, **Fill in an example truck**, **Check**, **Create approval**. It has 7 tests: the truck is limited to 89 km/h, so its two fastest tests are one. Braking for cars at **1.5** s instead of 1.6 s leaves **2 of 7** tests and costs **10** new runs.

Under **Approvals**, the **RXSWIN register** lists the software behind every RXSWIN before and after each update. Once an assessment says **Extension granted**, new updates start from that software.

**All updates** shows every update and its state. For a Jira dashboard, choose **Add gadget** and look for *Warrant*: it lists the planned releases and every update. The new dashboards have the same as a widget.
