# A session with the agent

Recorded in Rovo chat on our demo site: the first question on 22 December 2026 with Warrant 3.37, the rest on 21 December with 3.17 to 3.26. The questions and the answers are copied from the chat; tables are written as lists, and `[…]` marks what was left out. All test results are fictional sample data.

The state before: U-102 changes the brake threshold of the sample car from 1.2 s to 1.1 s and is in the Jira release 2027.01, planned for 15 January 2027. TD-38, *Warn the driver earlier in city traffic*, is in the same release, and nobody has assessed it. U-111 changes the brake threshold of a sample truck from 1.6 s to 1.5 s.

## 1. A release

> **Can release 2027.01 ship, and by when do we have to start driving?**

The agent calls `check-release` with the name of the Jira version.

> Not yet. With TD-38, which nobody has assessed, 0 of 10 tests count and 20 new runs are needed. Without it, 5 of 10 tests count and 9 new runs are needed. A person decides on the release.
>
> For release 2027.01:
>
> - **Last day to start driving:** 2027-01-06 (based on an example pace: 6 runs a day, then 5 working days before the release).
> - **With all changes in the same car (including TD-38):** The last day to start driving is 2027-01-04.
>
> **Change requests not yet assessed:** TD-38: Warn the driver earlier in city traffic (Warning lead time: 2 s to 2.2 s)
>
> **Updates in this release:** U-102 (Revision 2, TD-37): AEB brake threshold change. Alone, 5 of 10 tests count and 9 new runs are needed.

![The answer beside the page](images/agent-release.png)

Each number is on the page as well: *All updates*, *Releases planned in Jira*. The first sentence comes from the tool word for word: the agent never answers such a question with yes.

## 2. Tasks for a truck

> **Create the re-test tasks for U-111.**

The agent calls `plan-retest-tasks`, which writes nothing.

> For update U-111 (Revision 1), I have planned the creation of 5 re-test tasks in the TD Jira space. […]
>
> - Stationary car, 20 km/h, fully loaded
> - Stationary car, 70 km/h, fully loaded
> - Stationary car, 78 km/h, fully loaded
> - Moving car, 40 km/h, fully loaded
> - Moving car, 89 km/h, fully loaded
>
> Shall I go ahead and create these 5 re-test tasks for you?

> **Yes, create them.**

Rovo shows its review card before `create-retest-tasks` runs. The line *What happens* has to be exactly the one the plan returned, or the app refuses.

![The review card names every task that will be created](images/agent-card.png)

After *Confirm selected*:

> I have created the 5 re-test tasks for update U-111 (Revision 1) in the TD space:
>
> - Stationary car, 20 km/h, fully loaded: created as TD-46
> - Stationary car, 70 km/h, fully loaded: created as TD-47
> - Stationary car, 78 km/h, fully loaded: created as TD-45
> - Moving car, 40 km/h, fully loaded: created as TD-44
> - Moving car, 89 km/h, fully loaded: created as TD-48

In Jira, TD-48 reads: *Case: Moving car, 89 km/h, fully loaded. UN R131 paragraphs 5.2.1, 5.2.1.4, 6.5, 6.9.*

## What this shows, and what not

The numbers come from the tools; the sentences come from the model, so the words differ from one session to the next. [`test/rovo`](../test/rovo) checks what the tools return. It cannot check how the model phrases it.
