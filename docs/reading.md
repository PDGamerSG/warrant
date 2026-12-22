# How well a change request is read

Warrant reads a new value out of the title, the description and the comments of a Jira work item, by fixed rules and without a language model. This page says how often that goes wrong.

## The rule

A value is taken only when a sentence gives it clearly **and** nothing else in the request speaks against it. Otherwise Warrant asks, and quotes the sentence that made it ask. Among the things that speak against a value:

- another number further down, in the title or in a comment
- a limit to some speeds or some targets, such as "above 40 km/h", because the approval has one value for all
- a number that belongs to a second value the text does not name clearly
- a condition, a question, an idea, a list of values to try
- "do not take that one", "nothing to do on our side", "rejected"
- a report of what was driven, a test order, a default of the supplier, another vehicle
- the opposite of what the text wants: *the car should brake earlier* with a value that makes it brake later

A difference such as "0.1 s later than today" is a question too, and it names the value it would lead to.

## The test

Four sets of change requests were made up by a language model from nothing but the list of values and their meaning. It had no access to the reader, to its tests or to the earlier sets. Each request came with the answer a careful person would give. After each set we fixed the kinds of mistakes it showed, and only then opened the next one. The first run of each set is what counts, because the rules had never met those texts.

| First run on | Requests | A wrong value taken | A value or an open question passed over | Exactly the answer of a careful person |
|---|---|---|---|---|
| Set 1, the reader before this work | 60 | 12 requests (20 %) | 13 | 29 |
| Set 2 | 80 | 6 (7.5 %) | 6 | 43 |
| Set 3 | 100 | 5 (5 %) | 6 | 55 |
| Set 4 | 100 | 5 (5 %) | 10 | 67 |

To repeat a first run, score the set in [`test/updates/requests/`](../test/updates/requests) with the reader of that commit: set 1 at `09d9bba`, set 2 at `87be97b`, set 3 at `0baba38`, set 4 at `4492c8b`. [`request-sets.test.ts`](../test/updates/request-sets.test.ts) has the scoring.

Most of the rest are questions that a careful person would not have needed to ask, for example because a later comment settles the value in other words. A question costs a minute. A wrong value would cost a wrong answer.

Set 4 is different on purpose: mostly short, ordinary sentences, many with two changes at once. Before it, a review had found that "Brake threshold 1.1 s; warning 2.2 s" was read as one change. Half an answer is a wrong answer, so Warrant now also asks about every number left over. The reader without that change took a wrong value in 5 of these 100 requests as well, but passed over 18 values instead of 10.

Since then the rules have been fixed for the fourth set too. All 340 requests now run with the other tests, with no wrong value and one passed over, but that says little: these texts are known now. **For new texts, expect a wrong value in about one of twenty requests of this kind.** Many of them were written to be ambiguous, corrected or withdrawn.

One more mistake came up on 22 December, when a review typed short sentences of its own into the browser page: “Reduce the braking lead time from 1.2 s to 1.1 s” was taken for the lead time of the *warning*, with a wrong answer for all 20 runs. The lead time of the brakes is now read as the brake threshold. Where the text starts from a number that is the approved value of the other setting, Warrant asks.

## Real texts

Nobody publishes change requests for brakes. [Recalls](recalls.md) are public, and they talk about the same parts. They ask for no change, so the reader should stay silent. We ran it over all 10,623 vehicle recalls that the US road safety agency received from 2015 to 16 December 2026.

| | Texts | A value taken, always wrong | A question asked |
|---|---|---|---|
| First run | 10,623 | 2 | 23 |
| After the fix | 10,623 | 0 | 22 |

Both mistakes had one form: “equipped with a 6.8L engine and an optional trailer brake controller” was read as version 6.8 of the braking controller. An engine size is no longer a version, and the brake of a trailer is another part. This test shows how rarely the reader speaks up for nothing. It says nothing about the changes it misses.

## What follows from it

- Warrant always shows the sentence a value came from, beside the answer.
- Reading a work item decides nothing. A person confirms before it becomes an update, and checks the values again in the assessment.
- The comment that an automation rule writes names that sentence too, so that a wrong reading is visible in the work item.

The texts are in [`test/updates/requests`](../test/updates/requests), the scoring is in [`request-sets.test.ts`](../test/updates/request-sets.test.ts), and the reader is in [`read-change.ts`](../src/updates/read-change.ts) and [`doubts.ts`](../src/updates/doubts.ts).
