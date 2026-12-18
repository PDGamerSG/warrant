# Judge guide

About five minutes. You need a Jira Cloud site where you can install apps. Every number below is checked by [`test/judge-path.test.ts`](test/judge-path.test.ts).

The installation link is in the Devpost submission. All test results in the app are fictional and labelled SAMPLE.

## 1. Set up (one minute)

1. Install Warrant, open any Jira space and choose **Warrant** in the space navigation. In a new site, create a space first.
2. If the page says the database is being set up, wait a few seconds and press **Check again**.
3. Press **Load sample**. Warrant creates two Jira work items for two software updates.

## 2. The question (one minute)

The page opens on **U-102**: the brake threshold `aeb.ttc_brake_s` moves from 1.2 s to 1.1 s.

- **5 of 10** cases keep their evidence. **9** new test runs are needed.
- *Stationary car, 60 km/h, maximum mass* is **carried forward**: two runs were driven at exactly 1.1 s.
- Four stationary cases are **carried forward under assumption** EQ-1, which covers 1.0 to 1.2 s for named cases only.
- *Stationary car, 60 km/h, running order* **needs evidence**: one matching run exists, and R152 6.10 asks for two.
- The four moving-car cases **need evidence**: EQ-1 does not name them.

Press **Details** on any row to see the runs, each check with its measured value and limit, and the assumption.

Choose **U-101** in the list: an infotainment update that touches nothing in emergency braking. All 10 cases stay.

## 3. Move the value (one minute)

1. Back on U-102, drag the slider to **0.9 s**. The table follows at once: **0 of 10** supported, **20** new runs, five cases lose their evidence. Nothing is saved.
2. Open **Value map**. It lists every range exactly. Of the changed values, 1.1 s needs the fewest new runs.

## 4. Act on it (two minutes)

1. Press **Back to 1.1 s**, open **Re-test tasks** and confirm. Five tasks appear in Jira.
2. Drag to 0.9 s and press **Save as revision 3**. Confirm the tasks again: five are reused with the new target, five are created. None is duplicated.
3. Open **Add a result**, press **Fill in a sample failed run** and import it. *Stationary car, 40 km/h, maximum mass* goes **on hold**. Open its details to record a resolution.
4. Open **Assessment**, answer the questions and save. Then change the value or add a result: the saved assessment shows as out of date.
5. Open any of the created work items: the **Warrant** panel in the issue's context column shows the state of the update or case.

## 5. Ask Rovo

Needs Rovo on the site. Open the **Warrant** agent and ask:

- Which braking cases still need evidence for U-102?
- What happens to U-102 if the brake threshold is 1.15 s?
- Why does the stationary 60 km/h case in running order need evidence?

The agent has five read-only tools. The same five are MCP tools; an outside client needs a site admin to allow it.
