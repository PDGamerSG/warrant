# When a software update breaks emergency braking

The approval in the sample is made up. The danger is not. This page counts it in public data of the US road safety agency NHTSA, received from 1 January 2015 to 16 December 2026.

## Three updates that did it

In each of these recalls the maker's own report names an earlier software update as the cause. We read all three reports.

| Recall | Vehicles | What the update did |
|---|---|---|
| [18V-625](https://static.nhtsa.gov/odi/rcl/2018/RMISC-18V625-7554.pdf) | 86 | A service update of May 2018 damaged emergency braking. Garages were told to stop using it four weeks later. |
| [21V-846](https://static.nhtsa.gov/odi/rcl/2021/RCLRPT-21V846-2030.PDF) | 11,728 | An update sent over the air late on Saturday, 23 October 2021. The next morning drivers reported false warnings and false emergency braking. The maker switched both off or took the version back, and sent a corrected one on Monday. No crash or injury is known. |
| [24V-777](https://static.nhtsa.gov/odi/rcl/2024/RCLRPT-24V777-3311.PDF) | 50 | An update of the anti-lock brakes over the air did not fit the settings stored in the car. Brake assist, stability control and collision assist were off. Eight of the repaired cars got the wrong software and were recalled again, in 25V-513. |

Two more are close to what Warrant asks:

- **Was the new software really on the car?** In 25V-346, 556 vehicles had been repaired with new software according to the records, but it had not been loaded. Emergency braking still did not work.
- **One part changed, the other did not follow.** In 20V-144, 121,605 vehicles got new hardware whose code the software did not have. External testing found it.

## The count

[`recalls.csv`](recalls.csv) lists every recall, by number.

| | Recalls | Vehicles |
|---|---|---|
| About automatic emergency braking or its warning | 39 | 875,266 |
| of these, brakes when it should not | 10 | 601,550 |
| of these, the remedy names software | 18 | 731,712 |
| Not counted above: emergency braking is lost beside something else | 17 | 426,766 |
| Not counted above: the car brakes, the brake lights stay dark | 3 | 18,895 |

One recall, 26V-316, is almost half of the vehicles. It is repaired with software that changes when the car brakes.

[This query](https://data.transportation.gov/resource/6axg-epim.json?$select=count%28%2A%29%2Csum%28potentially_affected%29%2Csum%28case%28upper%28corrective_action%29%20like%20%27%25SOFTWARE%25%27%2C1%2Ctrue%2C0%29%29&$where=nhtsa_id%20in%28%2715V301000%27%2C%2715V366000%27%2C%2715V728000%27%2C%2716V756000%27%2C%2716V873000%27%2C%2718V620000%27%2C%2718V625000%27%2C%2719V539000%27%2C%2719V540000%27%2C%2719V907000%27%2C%2720V144000%27%2C%2720V262000%27%2C%2720V306000%27%2C%2721V846000%27%2C%2721V982000%27%2C%2722V107000%27%2C%2722V317000%27%2C%2722V334000%27%2C%2723V017000%27%2C%2723V395000%27%2C%2723V489000%27%2C%2723V805000%27%2C%2724V133000%27%2C%2724V349000%27%2C%2724V440000%27%2C%2724V613000%27%2C%2724V649000%27%2C%2725V035000%27%2C%2725V044000%27%2C%2725V346000%27%2C%2725V711000%27%2C%2725V712000%27%2C%2725V746000%27%2C%2726V215000%27%2C%2726V247000%27%2C%2726V316000%27%2C%2726V541000%27%2C%2726V744000%27%2C%2726V812000%27%29) asks the agency's data for the 39 recalls and returns the three totals. A word search over 11,899 recall records gave 149 candidates, and a language model read each of them once. All 25 recalls that the agency itself labels as automatic emergency or crash imminent braking were among them.

## What it does not show

- **Warrant would not have found these faults.** It says which approval tests a change touches, so that somebody drives them again before the release. No report names a missing or outdated test as the cause.
- **These are US recalls.** The US has no UN approvals, so no approval test stopped counting here.
- **It is no failure rate.** Nobody publishes how many updates went well.
- **New software as the remedy does not mean that new software was the cause.** Mostly the first version was already wrong.
