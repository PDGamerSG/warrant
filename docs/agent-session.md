# A session with the agent

Recorded on 21 December 2026 in Rovo chat on our demo site, with Warrant 3.17 and 3.18. The questions and the answers are copied from the chat; tables are written as lists, and `[…]` marks what was left out. All test results are fictional sample data.

The state before: U-102 changes the brake threshold of the sample car from 1.2 s to 1.1 s and is in the Jira release 2027.01, planned for 15 January 2027. TD-38, *Warn the driver earlier in city traffic*, is in the same release, and nobody has assessed it. U-111 changes the brake threshold of a sample truck from 1.6 s to 1.5 s.

## 1. A release

> **Can release 2027.01 ship, and by when do we have to start driving?**

The agent calls `check-release` with the name of the Jira version.

> For release 2027.01, you must start driving by **2027-01-06** to meet the planned release date of 2027-01-15.
>
> The release currently includes update U-102 (TD-37), which requires 9 new runs. Testing is estimated to take 2 days on the track, based on a pace of 6 runs a day with 5 working days allowed before the release.
>
> **Unassessed Changes:** The work item TD-38 ("Warn the driver earlier in city traffic") is part of this release but has not been assessed yet. The current numbers leave this change out.
>
> **Impact of All Changes:** If TD-38 is included in the same car, 0 of 10 tests will still count, requiring 20 new runs. In that case, you would need to start driving by **2027-01-04** (4 days on the track).
>
> Nothing was saved. […]

![The answer beside the page](images/agent-release.png)

Each number is on the page as well: *All updates*, *Releases planned in Jira*. The agent does not say that the release can ship, because no tool says so.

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
