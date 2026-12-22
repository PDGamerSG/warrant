# One question, asked of 1,212 real test runs

The approval in the sample is made up, because a real approval file is a trade secret. One part of Warrant can be tested on real cars all the same: the question [“Was this software on the car?”](evidence-rule.md#was-the-software-on-the-car). It rests on a claim about the world, that the moment braking begins tells two software versions apart.

## The data

The US road safety agency NHTSA has published test reports that list every single run: the time before impact at which the car warned the driver, and at which it began to brake. [`test/evidence/real-runs.csv`](../test/evidence/real-runs.csv) holds 1,212 of these runs, copied from the tables of six reports, with the page or table of each. Nine cars of model years 2020 to 2024 drove at a car, a bicycle or a motorcycle target, standing, slower or braking. The cars are called A to I here, because this is about the method and not about any car.

| Cars | Reports | Braking began means |
|---|---|---|
| A to E | NCAP-DRI-CIB-20-10, 20-09, 22-01, 22-09 and 22-02, Appendix C | Deceleration passes 0.15 g |
| F to I | DOT HS 813 758, Tables B-1 to C-14 | Deceleration reaches 0.25 g |

## What it showed

The first version of the check compared the measured time with the value set in the software. **On real cars that is little better than a coin.** The same car, on the same day, began to brake up to 0.87 s earlier in one test than in another (car D). A difference of 0.1 s between two versions disappears in that.

So the check changed. It now puts the time beside earlier runs of the *same test* on approved software.

For each run, the test asks twice: once as if the car had the software its row names, once as if it had not been updated. The two versions brake 0.1 s apart, as in the sample.

| Measured | Target | Runs | Beside one set value: wrong | Beside two earlier runs of the same test: wrong |
|---|---|---|---|---|
| Start of braking | Car | 129 | 46 % | **14 to 17 %** |
| Start of braking | Bicycle, motorcycle | 1,053 | 42 % | **15 %** |
| Warning | Car | 129 | 45 % | 23 to 26 % |
| Warning | Bicycle, motorcycle | 983 | 46 % | 25 to 26 % |

Where two numbers stand, the first is a needless question and the second a mix-up that was missed. “One set value” is the best value a car could have, its own average, so the real figure without earlier runs is not better than this.

`npx vitest run test/evidence/real-runs.test.ts` repeats it with the function the app uses.

**See it run by run:** the [browser preview](https://warrant.pallabdas.me/#real) shows the 129 runs of cars A to E. There every run is booked as software that brakes 0.1 s later, although nobody updated the car. Warrant asks in 105 of them and misses 24. That is one direction only, so the share is not the one in the table.

## What follows

- **It stays a question.** One run points the wrong way about one time in seven. Warrant asks a person and never judges the run.
- **Measure the time in the approval tests too.** Without it, the later question has nothing to stand on. Warrant then says that only the set values were compared.
- **The warning is a weaker sign** than the start of braking.

## What it does not show

- No report tests two software versions. The 0.1 s is calculated, by moving the times of the other version.
- There are no pedestrian targets, trucks or buses among these runs, and the tests follow US procedures, not UN R152.
- Cars A to E were each tested on one day and one track. Between days and tracks the times may differ more.
- Groups of fewer than three runs are left out.
