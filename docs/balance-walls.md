# Where the campaign is tight, and where it is not

A first-pass answer to "is there a stage a player cannot afford to beat", so that pricing is decided
by numbers rather than by a percentage change.

## Income, correctly

The first clear of a stage does **not** pay its listed reward. `campaignBaseGold` pays
`round((listed + stars x 15) x 2.5)` and `computeRunGold` adds the objective bonus, so a three-star
first clear of stage 1 pays 370, not 87. Getting this wrong once made every number below twice as
gloomy as it is: the first version of this file used the listed rewards and reported a 52,556
shortfall. The real figure is 32,663.

## The model

For each stage N the player is assumed to have cleared 1..N-1 once, so the budget is the sum of those
first-clear payouts. The budget is spent greedily on whatever raises DPS most per gold - weapon
unlocks, weapon levels, hero unlocks, hero levels. That DPS is compared with what the stage demands:

- **No boss:** every zombie has to fall inside the clock, so demand is
  `zombieCount x 145 x hpScale / durationSec`.
- **Boss stage:** the stage ends when the boss dies, not when the street is empty, so demand is
  `boss HP / 12s` - a kill window, not a street-clearing race. The first version of this file
  demanded half the street as well, which is why it invented walls that a measured run disproved.

Zombie HP is `round(145 x hpScale)` (`GameEngine.ts`); boss HP is `920 x hpScale`, which reproduces
both bosses measured on real runs - 994 on stage 3 (`1.08`) and 2232 on stage 13 (`2.426`).

DPS is `weaponDamage(level) x fireRate x pellets x heroDamageMult(level)`, with
`weaponDamage = base x (1 + (level-1) x 0.22)` and `heroDamageMult = bonus x (1 + (level-1) x 0.08)`.

Not in the model, all of which raise real DPS: attachments, perks, crits, ultimates, the squad.
Survival is not modelled either, only damage against the clock.

## The result

| stage | budget | affordable DPS | demanded | ratio |
|---|---|---|---|---|
| 1 | 0 | 110 | 102 | 1.08 |
| 2 | 370 | 134 | 114 | 1.18 |
| 3 | 872 | 198 | 83 | 2.39 |
| 4 | 1,550 | 250 | 140 | 1.78 |
| 5 | 2,452 | 317 | 104 | 3.04 |
| 6 | 3,730 | 401 | 177 | 2.27 |
| 7 | 5,282 | 512 | 192 | 2.67 |
| 8 | 7,110 | 618 | 129 | 4.79 |
| 9 | 9,212 | 678 | 222 | 3.06 |
| 10 | 11,590 | 709 | 146 | 4.86 |
| 11 | 14,242 | 709 | 252 | 2.81 |
| 12 | 17,170 | 709 | 267 | 2.65 |
| 13 | 20,372 | 709 | 172 | 4.12 |
| 14 | 23,850 | 709 | 300 | 2.36 |
| 15 | 27,602 | 709 | 190 | 3.72 |

## What it says

**No walls.** The lowest ratio in the campaign is stage 1 at 1.08 - the tutorial stage, where the
player has no gold and an unupgraded rifle, and it still clears. Everything from stage 2 on is 1.18
or better, and the boss stages are the most comfortable of all because a boss only has to be killed,
not out-raced.

So the campaign is clearable at today's prices and no stage-1 payout change is needed. The only
number worth knowing is the other one: a full campaign clear pays 31,630 gold against 64,293 of gold
sinks - about two clears to buy and max everything. That is a progression length, not a wall, and it
is a design call rather than a defect.
