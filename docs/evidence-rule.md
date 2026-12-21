# The evidence rule

For one software update revision, the rule decides for each modeled case of the approval's regulation whether existing approval evidence still supports the new build. That is UN R152 for passenger cars and vans, and UN R131 for trucks and buses. The rule is the same for both; the cases, the limits and a few conditions differ. It is deterministic. No language model takes part.

## Words

The app says *test* where this page says *case*, *still counts* for *keeps evidence*, *fully loaded* for maximum mass and *driver only* for running order.

- **Case:** a scenario (stationary car, moving car, crossing pedestrian, crossing bicycle), a subject speed with its tolerance, and a load state. All 44 of R152 paragraphs 6.4 to 6.7 are modeled: 22 for passenger cars (M1) and 22 for vans (N1). Those of R131 are [below](#trucks-and-buses-un-r131). An approval has the ones it was granted on; the sample has the ten car-to-car cases for passenger cars.
- **Test group:** car-to-car, pedestrian or bicycle. Failed runs are counted per group.
- **Run:** one test drive on one build, with the full calibration it was driven with, the measured setup and the result of each check.
- **Report:** a Technical Service report that records a case as passed for a build. It counts as a pair of runs. The rule covers it and both implementations test it; the app does not offer a way to enter one yet.
- **AEB input:** a parameter or component declared to influence emergency braking, or only some test groups of it. For a case, only the inputs that influence its group matter. An item with no declaration influences everything. Saying that an item influences less than everything needs a name, a date and a basis.
- **Assumption:** a reviewer's statement that, for named cases, results with one parameter anywhere in a range are interchangeable. It must state the value of every other AEB input. It has an author, a basis and an approval date, and can expire or be withdrawn. It is never edited: a withdrawn one stays on record.
- **Statement about a version:** a named reviewer's word that two versions of a component differ in nothing that matters to braking, except the values listed as changed in an update. It has a basis and a date, is never edited, and can be withdrawn.
- **Resolution:** a reviewer's documented answer to a failed run, with the Technical Service's reference (R152 6.10.2). It says whether the cause was a fault in the test setup or something else.

## What the official texts say

The rule is ours. The texts ask the question and leave the method open.

- **The question, test by test.** The [guidance on UN R156](https://docs.un.org/en/ECE/TRANS/WP.29/2026/46) (paragraph 7.1.1.9 there) wants a process that assesses whether an update might change the outcome of an approval test under the conditions in which it was driven, and what evidence that conclusion needs. It names no way to decide.
- **The data.** In November 2025 the UN's vehicle forum adopted a [model paragraph](https://docs.un.org/en/ECE/TRANS/WP.29/2025/147) for its regulations: the manufacturer gives the Technical Service information, such as software versions and system parameters, on all hardware and software that influences performance, and it is appended to the test report. That is the table an approval in Warrant begins with, and the dossier prints it. It is [proposed for R152 and R131](https://docs.un.org/en/ECE/TRANS/WP.29/GRVA/2026/27) and not in force there.
- **Warrant is stricter.** Under R152 7.1.1 an authority may extend an approval when it considers that a change has no adverse effect. Warrant counts a result only when nothing that matters to braking has changed, or when a named engineer has accepted the range. So an authority may accept more than Warrant does. No text we know mentions such an accepted range.

## Steps

1. **Compatible evidence.** Keep runs and reports for the case with the approval's vehicle variant and test-plan revision, on a known build in the approval's baseline branch. The new build must be in that branch too. A run must also have been driven inside the test conditions Warrant records (listed below). Everything else is history and never counts.
2. **Readable evidence.** If the viewer cannot open any compatible source, the case is *Evidence restricted* and nothing else about it is shown. If Warrant cannot read one, it is *Unable to verify*. Both are decided over all evidence, so a hidden failure never leaves an older pass on show.
3. **Differences.** For each run, list the AEB inputs whose value differs from the new build. A run with no differences was driven on the new values. Two versions of a component are no difference when statements in force lead from one to the other, directly or over versions in between.
4. **Failures on the new values.** One unresolved failure puts the case *On hold*. Two failures, resolved or not, also put it on hold, because R152 6.10.1 and R131 6.9.1 allow one repeat.
5. **What a resolved failure leaves.** After a setup fault, earlier passes still count. After any other cause, only passes driven later count.
6. **Keeps evidence.** Two passing runs, or one report, with no differences. One run never closes a case (R152 6.10.1, R131 6.9.1).
7. **Keeps, by assumption.** Two passing runs, or one report, where each has no differences or differs only in the parameter of one active assumption that names the case. The run's value and the new value both lie in the range, and the new build has every value the assumption states. Two assumptions never combine.
   - Results that an assumption calls interchangeable include the failures. Steps 4 and 5 apply to all runs the assumption covers: an unresolved failure, or two failures, holds the case.
   - Once a run on the new values has failed, no assumption carries the case, even after the failure is resolved. It needs two passing runs on the new values.
8. **Needs new runs.** Otherwise. The reason is the first that applies to any passing run:
   1. one run already matches, and a second is missing
   2. the passes were driven before a failure that was not a setup fault
   3. a run on the new values failed, so the assumption no longer applies
   4. the assumption's range also contains failures that hold it
   5. a value lies outside the assumption's range
   6. another AEB input differs from what the assumption states, or the assumption does not state it
   7. no active assumption names this case for the changed parameter
   8. more than one parameter changed
   9. a component changed
   10. there is no compatible passing evidence

A run passes only when every check in the case passes: impact speed within its limit, warning timing, warning modes, braking demand and activation. The limit comes from the table for the vehicle category and the target (5.2.1.4, 5.2.2.4 and, in R152, 5.2.3.4). It is read at the measured closing speed for a car target and at the measured vehicle speed for a crossing one, taking the next higher row between two listed speeds.

## Trucks and buses: UN R131

- **Which cases.** For a standing car, a car ahead at 20 km/h and a crossing child, each at three speeds: 20 km/h, the highest speed that must end without any impact, and 8 km/h more (6.4 to 6.6). Those speeds depend on the class: above 8 t, or up to 8 t and derived from a car or van, with hydraulic brakes, or with other brakes. There is no bicycle test.
- **The highest speed of the vehicle.** No case is faster than the vehicle can go. A truck limited to 89 km/h therefore has two cases with a car ahead instead of three. Speeds that become equal count as one case; the text does not say so, this is our reading.
- **Load.** Maximum mass always. With the driver only where the Technical Service tested that as well (6.2.1 b).
- **Tolerances.** 2 km/h both ways, cut where the required speed range ends. For the moving target the Official Journal prints +/- 2 km/h for both vehicles; the UN text, ECE/TRANS/WP.29/2022/76, has +0/-2. Only the UN text has legal effect, so Warrant uses it.
- **A limit can change inside the tolerance.** At 70 km/h a truck may not hit the car at all, at 71 km/h it may do so with up to 28 km/h. Warrant reads the limit at the speed that was driven, as the note to the table says.
- **Lateral offset.** 0.2 m for both targets. That the child meets the front within 0.1 m of its centre (6.6.1) has no column, so the lab has to confirm it.
- **Failed runs.** 10% for both groups (6.9.1). With fewer than ten runs in the pedestrian group, more may be driven to reach ten.

## New runs needed

Two per case that needs new runs, or one where a passing run already matches. A case on hold counts the runs it still needs once its failures are resolved, so a failed run never lowers the total.

## A new version of a component

Almost every software update raises the version of the controller it changes. The number does not say what is new inside, so without more every run on the old version is lost. An engineer who knows can state that nothing else in braking changed. Then only the listed values are compared, by the same steps. A failure on one of the two versions then counts for the other as well.

This is a person's word, not a test. The page names the person, the date and the basis beside the answer. The assessment and the dossier list the statement, and the agent repeats it. A statement that turns out wrong hides a real change, like a wrong declaration of influence.

## The value map

The rule compares a proposed value only with fixed numbers: the values runs were driven with, the ends of assumption ranges, and assumption baselines. Between two neighbouring numbers no comparison can change, so neither can the answer. Warrant evaluates each of those numbers and one value between each pair. That covers the whole range exactly, without sampling.

## Several updates in one release

The changes of all chosen updates are put on the approved software together, and the rule decides that software like any other. If two updates set one value differently, there is nothing to decide. A test that counts in every update alone but not in the release is named: usually because two values now differ from the tested ones, and assumptions never combine.

A fix version in Jira is read the same way: every update whose work item carries it belongs to that release. Change requests in the release that nobody has assessed are named beside the answer and are not part of it.

## The same change on other vehicles

A change is decided again for every other approval that has the same value or component, with that approval's own software, runs and assumptions. A changed value is carried over only between vehicles under the same regulation, because it is tuned for them. A new version of a component is carried over to all: the same controller can be in a car and in a truck.

## After an extension

Once the newest assessment of an update says that an extension was granted, its software is the approved one and new updates start from it. That changes what an update is compared with on paper. It does not change step 3: every run is still compared with the new software by the values it was driven with.

## Results in the lab's own columns

A table with other column names is matched by those names, and a person checks the match. Units are converted (m/s, mph, cm, mm, ms, klx), and common words for pass, fail and the two loads are understood. An impact speed is kept to one decimal and always rounded up, because a run rounded down could pass a limit it missed. What cannot be read stays as it was, and the check of the rows refuses it.

## Was the software on the car?

A run counts for the software its row names, so a car that was not updated before the test would give wrong evidence. Two optional columns help: `brake_ttc_s` and `warning_ttc_s`, the time to collision when braking began and when the warning came. An approval says which of its values they measure.

When the measured time fits an approved software better than the software the row names, nothing is stored and Warrant asks. What it is compared with matters. If Warrant already holds runs of the same test on approved software with that time, the new time is put beside theirs: a car brakes at another time in another test, and a measured start of braking comes later than the value set in the software. Without such runs only the set values can be compared, and the question says so. Tested on 1,212 published runs of nine real cars, the first way is wrong in about one run of seven, the second in almost every other one: see [real-runs.md](real-runs.md).

No tolerance is assumed: only the two distances are compared, and equal ones raise no question. If the two values are the same, the time cannot tell them apart. A person can confirm the software; the history keeps who did, and the details of the test keep the remark. The rule itself does not change: a confirmed run counts like any other.

## Test conditions

Recorded and checked for each run: subject and target speed with tolerance, load state, lateral offset (0.2 m for cars, 0.1 m for crossing targets, 0.2 m for both under R131), straight approach (2 s), time to collision at the start (4 s), dry surface, slope (1%), temperature (0 to 45 °C), light (above 1,000 lux for cars, 2,000 for crossing targets) and fuel (50%).

Not recorded, so the lab has to confirm them: visibility (6.1.3), wind (6.1.4), even light and sun angle (6.1.5), added mass and load distribution (6.2.1), the target type (6.3.1), that tolerances were held until the system intervened, and that a bicycle target was hidden while it accelerated (6.7.1).

## What it leaves out

- Every other regulation. If an item of the approval is marked as also serving one, a change to it names that regulation as a check of its own.
- False reactions (5.1.6 and Annex 3 of both; R131 also has a driven test for them, 6.10), failure detection, deactivation, and the electronic-systems assessment in Annex 3. A changed brake threshold can affect false reactions. A reviewer must look at them separately, and the assessment asks for the answer and the document behind it.
- Extra speeds the Technical Service may choose to test (6.4 to 6.7, 6.10.2).
- Tests under deviating conditions that a Technical Service has agreed to (6.1.6). Warrant sets those runs aside.
- Whether braking was held until standstill or contact. A run that stays under its impact limit passes here, also if the car eased off early.
- A decision on the limit for failed runs: 10% for car-to-car and pedestrian tests, 20% for bicycle tests (6.10.1). Warrant shows the share per group, resolved failures included, and warns above the limit.
- The cause of a failed run that was set aside. R152 6.10.2 asks for it for any failed run.
- Whether a declaration of influence or a statement about a version is right. Engineers make them, and an undeclared item counts as influencing everything.

## Editions

- The cases come from UN Regulation No. 152, 02 series of amendments, Supplement 3, as published in [OJ L 2024/2497](https://eur-lex.europa.eu/eli/reg/2024/2497/oj). The sample approval was granted to that edition, and every approval set up in Warrant is assessed against it.
- Supplement 4 ([ECE/TRANS/WP.29/2025/16](https://docs.un.org/en/ECE/TRANS/WP.29/2025/16), in force since 26 September 2025) adds paragraph 6.11: validated virtual testing for some of these tests. At least 30% of the required tests stay physical; for an extension the share may be lower and is agreed with the authority or its Technical Service (6.11.3.1). Warrant counts driven runs only.
- Supplement 5 ([ECE/TRANS/WP.29/2025/91](https://docs.un.org/en/ECE/TRANS/WP.29/2025/91), in force since 11 January 2026) changes only when the system switches itself on again (5.4.1.1). Neither supplement changes a speed or a limit.
- The cases for trucks and buses come from UN Regulation No. 131, 02 series, Supplement 1, as published in [OJ L 2025/1329](https://eur-lex.europa.eu/eli/reg/2025/1329/oj). Supplements 2 to 4 change none of its speeds or limits. Supplement 4 lets some lighter vehicles be approved against R152 instead; Warrant does not offer that.
- UN Regulation No. 156 is published in OJ L 82, 9.3.2021, as 2021/388. Its 01 series ([ECE/TRANS/WP.29/2025/142](https://docs.un.org/en/ECE/TRANS/WP.29/2025/142)) inserts a paragraph, so 7.1.1.9 (b) becomes 7.1.1.10 (b). Approvals to the original version remain valid and can be extended, but from 1 September 2030 other countries need not accept them, with exceptions.

Only the original UN/ECE texts have legal effect.
