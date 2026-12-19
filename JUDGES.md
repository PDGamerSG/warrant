# Judge guide

About five minutes for parts 1 to 5, two more for part 6. You need a Jira Cloud site where you can install apps. The numbers below are checked by [`test/judge-path.test.ts`](test/judge-path.test.ts).

The installation link is in the Devpost submission. All test results in the app are fictional and labelled SAMPLE.

## 1. Set up (one minute)

1. Install Warrant. In Jira's sidebar choose **Apps**, then **Warrant**, and pick a space for its work items. If the site has only one space, it is already chosen. Warrant is also a tab inside every space, sometimes under **More**. On a new site, create a space first.
2. Right after installing, the page gets its database ready and continues by itself. You can already try values meanwhile.
3. Press **Load sample**. Warrant creates two Jira work items for two software updates.

## 2. The question (one minute)

The page opens on **U-102**: emergency braking starts 1.1 s before impact instead of 1.2 s. The car was approved on 20 runs, two for each of ten cases.

**5 of 10 cases keep their evidence: drive 9 new runs, not 20.**

- *Stationary car, 60 km/h, maximum mass* **keeps its evidence**: two runs were driven at exactly 1.1 s.
- Four stationary cases keep it **by assumption** EQ-1: an engineer accepted 1.0 to 1.2 s for named cases.
- *Stationary car, 60 km/h, running order* needs **one** more run; the regulation asks for two.
- The four moving-car cases need two each. EQ-1 does not name them.

Press **Details** on any row for the runs, each check with its measured value and limit, and the assumption. The **Help** tab explains the words.

Choose **U-101**, an infotainment update. All 10 cases keep their evidence, and the page says who declared that the change does not affect braking.

## 3. Try other values (one minute)

1. Back on U-102, drag the slider to **0.9 s**. At once: **0 of 10**, **20** new runs. Nothing is saved. The chart shows every value of the range.
2. Under **Value to change**, pick *Warning lead time* and try 2.2 s. Two values now differ from the approval, assumptions never combine, and no case keeps its evidence.
3. Press **Assess another change** and change only the warning lead time, to 2.2 s. Warrant creates **U-103**. All 10 cases keep their evidence under EQ-2.

## 4. Act on it (two minutes)

1. On U-102 at 1.1 s, open **Re-test tasks** and press **Create 5 tasks**. They appear in Jira. Below them: one study that covers five cases could save all **9** runs, and the runs in track order. **Attach the sheet for the lab** puts a file on the update's work item; **Add results** can read it back from there once it is filled in.
2. Open **Add results**, fill in the sample failed run and add it: 12 km/h impact, limit 0. *Stationary car, 40 km/h, maximum mass* goes **on hold**, and the total rises to **11** new runs.
3. Open its **Details** and record the cause. The hold ends, but the case still needs two runs: a run on the new value failed, so the assumption no longer carries it.
4. Open **Assessment**, press **Fill in sample answers** and save. **Attach as a file** puts it on the Jira work item, where anyone can check that it was not changed. This repository has a script for that: `node scripts/verify-assessment.mjs U-102-A1.json`. Then save another value: the assessment shows as out of date.
5. Open any of the created work items. The **Warrant** panel shows the state of the update or case. In a narrow view, Jira folds it under **Apps**.

**Start over with a fresh sample** at the bottom of the page removes the updates, results and assessments Warrant stored. The Jira work items stay.

## 5. Ask Rovo

Needs Rovo on the site. Press **Ask the Warrant agent** on the page, or open the agent and ask:

- Which braking cases still need runs for U-102?
- What happens to U-102 if the brake threshold is 1.15 s?
- How could we avoid some of these runs?
- Create the re-test tasks for U-102.

For the last one, the agent shows the list and asks first. After your yes, Rovo shows its own review card, and the app accepts only the code from that list.

## 6. Your own approval (two minutes)

The sample is one approval. Any other is set up from two tables.

1. Press **Approvals** at the top, then **Set up your own approval** and **Fill in an example van**. It is a fictional van with pedestrian and bicycle tests, whose crossing targets have a braking threshold of their own.
2. Press **Check**: **22 of 22** cases have a complete pair of runs, 44 runs read. Change any cell first if you want to see what a mistake does.
3. Press **Create approval**, then **Assess a change**. Set *Brake threshold, crossing* to **1.1** and create the update. The title is optional.
4. **10 of 22 cases keep their evidence: drive 24 new runs, not 44.** The car-to-car cases keep theirs, because an engineer declared that this value is only read for crossing targets. The page names that engineer.
5. Open **Re-test tasks**: the 24 runs in track order, and the sheet for the lab.

Under **Approvals**, the **RXSWIN register** lists the software behind every RXSWIN before and after each update, as UN R156 asks (7.1.2.3). It is built from the approval and the saved assessments.

**All updates** shows every update and its state. On sites that already have Jira's new dashboards, the same table is a widget.

For a workflow, a Jira admin can add the rule *Braking-test evidence is complete (Warrant)* to a transition. Jira then refuses to close an update that still has open cases or no current assessment.
