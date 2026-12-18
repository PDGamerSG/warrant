# The evidence rule

For one software update revision, the rule decides for each modeled UN R152 case whether existing approval evidence still supports the new build. It is deterministic. No language model takes part.

## Words

- **Case:** a scenario (stationary or moving car), a subject speed with its tolerance, and a load state. Ten are modeled.
- **Run:** one test drive on one build, with the full calibration it was driven with, the measured setup and the result of each check.
- **Report:** a Technical Service report that records a case as passed for a build. It counts as a pair of runs.
- **AEB input:** a parameter or component declared to influence emergency braking. An item with no declaration influences everything.
- **Assumption:** a reviewer's statement that, for named cases, results with one parameter anywhere in a range are interchangeable while every other listed parameter has its baseline value. It has an author, a basis, and can expire or be withdrawn.
- **Resolution:** a reviewer's documented answer to a failed run.

## Steps

1. **Compatible evidence.** Keep runs and reports for the case with the approval's vehicle variant and test-plan revision, on a known build in the approval's baseline branch. A run must also have been driven inside the case's test conditions (R152 6.1 to 6.5). Everything else is history and never counts.
2. **Readable evidence.** If the viewer cannot open any compatible source, the case is *Evidence restricted* and nothing else about it is shown. If Warrant cannot read one, it is *Unable to verify*. Both are decided over all evidence, so a hidden failure never leaves an older pass on show.
3. **Differences.** For each run, list the AEB inputs whose value differs from the new build.
4. **Failures.** If a run with no differences failed any check and has no resolution, the case is *On hold*. A resolution takes that run out; the rest must still hold up on their own.
5. **Carried forward.** Two passing runs, or one report, with no differences. One run never closes a case (R152 6.10.1).
6. **Carried forward under assumption.** Two passing runs, or one report, where each has no differences or differs only in the parameter of one active assumption that names the case. The run's value and the new value both lie in the range, and the new build has every baseline value. Two assumptions never combine.
7. **Needs evidence.** Otherwise. The reason is the first that applies to any passing run:
   1. one run already matches, and a second is missing
   2. a value lies outside the assumption's range
   3. another parameter differs from the assumption's baseline
   4. no active assumption names this case for the changed parameter
   5. more than one parameter changed
   6. a component changed
   7. there is no compatible passing evidence

A run passes only when every check in the case passes: impact speed within the limit for its measured closing speed (R152 5.2.1.4), warning timing, warning modes, braking demand and activation.

## New runs needed

Two per case that needs evidence, or one where a passing run already matches. Cases on hold are counted separately, because a resolution may release them without a new run.

## The value map

The rule compares a proposed value only with fixed numbers: the values runs were driven with, the ends of assumption ranges, and assumption baselines. Between two neighbouring numbers no comparison can change, so neither can the answer. Warrant evaluates each of those numbers and one value between each pair. That covers the whole range exactly, without sampling.

## What it leaves out

- Pedestrian (6.6) and bicycle (6.7) tests, vehicles of category N1, and every other regulation.
- Tests under deviating conditions that a Technical Service has agreed to (6.1.6). Warrant sets those runs aside.
- The limit of 10% failed runs per category (6.10.1). The page states the rule; Warrant does not count it.
- Whether a declaration of influence is right. Engineers make it, and an undeclared item counts as influencing everything.

Source: UN Regulation No. 152, 02 series of amendments, Supplement 3, as published in [OJ L 2024/2497](https://eur-lex.europa.eu/eli/reg/2024/2497/oj). UN Regulation No. 156 is published in OJ L 82, 9.3.2021, as 2021/388. Only the original UN/ECE texts have legal effect.
