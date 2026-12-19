# The evidence rule

For one software update revision, the rule decides for each modeled UN R152 case whether existing approval evidence still supports the new build. It is deterministic. No language model takes part.

## Words

- **Case:** a scenario (stationary car, moving car, crossing pedestrian, crossing bicycle), a subject speed with its tolerance, and a load state. All 44 of paragraphs 6.4 to 6.7 are modeled: 22 for passenger cars (M1) and 22 for vans (N1). An approval has the ones it was granted on; the sample has the ten car-to-car cases for passenger cars.
- **Test group:** car-to-car, pedestrian or bicycle. Failed runs are counted per group.
- **Run:** one test drive on one build, with the full calibration it was driven with, the measured setup and the result of each check.
- **Report:** a Technical Service report that records a case as passed for a build. It counts as a pair of runs.
- **AEB input:** a parameter or component declared to influence emergency braking, or only some test groups of it. For a case, only the inputs that influence its group matter. An item with no declaration influences everything. Saying that an item influences less than everything needs a name, a date and a basis.
- **Assumption:** a reviewer's statement that, for named cases, results with one parameter anywhere in a range are interchangeable. It must state the value of every other AEB input. It has an author, a basis and an approval date, and can expire or be withdrawn. It is never edited: a withdrawn one stays on record.
- **Resolution:** a reviewer's documented answer to a failed run, with the Technical Service's reference (R152 6.10.2). It says whether the cause was a fault in the test setup or something else.

## Steps

1. **Compatible evidence.** Keep runs and reports for the case with the approval's vehicle variant and test-plan revision, on a known build in the approval's baseline branch. The new build must be in that branch too. A run must also have been driven inside the test conditions Warrant records (listed below). Everything else is history and never counts.
2. **Readable evidence.** If the viewer cannot open any compatible source, the case is *Evidence restricted* and nothing else about it is shown. If Warrant cannot read one, it is *Unable to verify*. Both are decided over all evidence, so a hidden failure never leaves an older pass on show.
3. **Differences.** For each run, list the AEB inputs whose value differs from the new build. A run with no differences was driven on the new values.
4. **Failures on the new values.** One unresolved failure puts the case *On hold*. Two failures, resolved or not, also put it on hold, because R152 6.10.1 allows one repeat.
5. **What a resolved failure leaves.** After a setup fault, earlier passes still count. After any other cause, only passes driven later count.
6. **Keeps evidence.** Two passing runs, or one report, with no differences. One run never closes a case (R152 6.10.1).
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

A run passes only when every check in the case passes: impact speed within its limit, warning timing, warning modes, braking demand and activation. The limit comes from the table for the vehicle category and the target (R152 5.2.1.4, 5.2.2.4, 5.2.3.4). It is read at the measured closing speed for a car target and at the measured vehicle speed for a crossing one, taking the next higher row between two listed speeds.

## New runs needed

Two per case that needs new runs, or one where a passing run already matches. A case on hold counts the runs it still needs once its failures are resolved, so a failed run never lowers the total.

## The value map

The rule compares a proposed value only with fixed numbers: the values runs were driven with, the ends of assumption ranges, and assumption baselines. Between two neighbouring numbers no comparison can change, so neither can the answer. Warrant evaluates each of those numbers and one value between each pair. That covers the whole range exactly, without sampling.

## Test conditions

Recorded and checked for each run: subject and target speed with tolerance, load state, lateral offset (0.2 m for cars, 0.1 m for crossing targets), straight approach (2 s), time to collision at the start (4 s), dry surface, slope (1%), temperature (0 to 45 °C), light (above 1,000 lux for cars, 2,000 for crossing targets) and fuel (50%).

Not recorded, so the lab has to confirm them: visibility (6.1.3), wind (6.1.4), even light and sun angle (6.1.5), added mass and load distribution (6.2.1), the target type (6.3.1), that tolerances were held until the system intervened, and that a bicycle target was hidden while it accelerated (6.7.1).

## What it leaves out

- Every other regulation.
- False reactions (5.1.6 and Annex 3), failure detection, deactivation, and the electronic-systems assessment in Annex 3. A changed brake threshold can affect false reactions. A reviewer must look at them separately.
- Extra speeds the Technical Service may choose to test (6.4 to 6.7, 6.10.2).
- Tests under deviating conditions that a Technical Service has agreed to (6.1.6). Warrant sets those runs aside.
- A decision on the limit for failed runs: 10% for car-to-car and pedestrian tests, 20% for bicycle tests (6.10.1). Warrant shows the share per group, resolved failures included, and warns above the limit.
- The cause of a failed run that was set aside. R152 6.10.2 asks for it for any failed run.
- Whether a declaration of influence is right. Engineers make it, and an undeclared item counts as influencing everything.

## Editions

- The cases come from UN Regulation No. 152, 02 series of amendments, Supplement 3, as published in [OJ L 2024/2497](https://eur-lex.europa.eu/eli/reg/2024/2497/oj). The sample approval was granted to that edition, and every approval set up in Warrant is assessed against it.
- Supplement 4 ([ECE/TRANS/WP.29/2025/16](https://docs.un.org/en/ECE/TRANS/WP.29/2025/16)) adds paragraph 6.11: validated virtual testing for some of these tests. For an extension, the share of driven tests is agreed with the authority or its Technical Service. Warrant counts driven runs only.
- UN Regulation No. 156 is published in OJ L 82, 9.3.2021, as 2021/388. Its 01 series ([ECE/TRANS/WP.29/2025/142](https://docs.un.org/en/ECE/TRANS/WP.29/2025/142)) inserts a paragraph, so 7.1.1.9 (b) becomes 7.1.1.10 (b). Approvals to the original version remain valid and can be extended.

Only the original UN/ECE texts have legal effect.
