# Where the campaign is tight, and where it is not

A first-pass answer to "is there a stage a player cannot afford to beat", so that pricing is decided
by numbers rather than by a percentage change.

## The model

For each stage N, the player is assumed to have cleared stages 1..N-1 once, so the budget is the sum
of their first-clear gold. That budget is spent greedily on whatever raises DPS most per gold:
weapon unlocks, weapon levels, hero unlocks and hero levels. The resulting DPS is compared with what
the stage demands:

- **No boss:** every zombie has to fall inside the clock, so demand is
  `zombieCount x 145 x hpScale / durationSec`.
- **Boss stage:** the stage ends when the boss dies, not when the street is empty, so demand is
  `half the zombie HP inside the clock + boss HP in a 12 second kill window`.

Zombie HP is `round(145 x hpScale)` (`GameEngine.ts`), boss HP is `920 x hpScale`, which reproduces
both bosses measured on real runs: 994 on stage 3 (`1.08`) and 2232 on stage 13 (`2.426`).

DPS is `weaponDamage(level) x fireRate x pellets x heroDamageMult(level)` with
`weaponDamage = base x (1 + (level-1) x 0.22)` and `heroDamageMult = bonus x (1 + (level-1) x 0.08)`.

Not in the model, all of which raise the player's real DPS: attachments, perks, crits, ultimates and
the squad. Survival is not modelled either, only damage against the clock.

## The result

| stage | budget | affordable DPS | demanded | ratio |
|---|---|---|---|---|
| 1 | 0 | 110 | 102 | 1.08 |
| 2 | 87 | 110 | 114 | 0.97 |
| 3 | 227 | 134 | 143 | 0.94 |
| 4 | 437 | 159 | 140 | 1.13 |
| 5 | 737 | 183 | 186 | 0.98 |
| 6 | 1,187 | 224 | 177 | 1.26 |
| 7 | 1,747 | 268 | 192 | 1.40 |
| 8 | 2,417 | 317 | 232 | 1.36 |
| 9 | 3,197 | 369 | 222 | 1.67 |
| 10 | 4,087 | 426 | 264 | 1.61 |
| 11 | 5,087 | 486 | 252 | 1.93 |
| 12 | 6,197 | 550 | 267 | 2.06 |
| 13 | 7,417 | 618 | 314 | 1.97 |
| 14 | 8,747 | 678 | 300 | 2.26 |
| 15 | 10,187 | 709 | 349 | 2.03 |

## What it says

There is no late wall. Stage 13 sits at 1.97x its demand, and the bot runs that failed there died to
a charger at 66.8 seconds, not to a lack of damage.

The tight stages are the first ones: 2, 3 and 5 sit at 0.94 to 0.98 of their demand, where the
player has 87 to 737 gold and cannot buy much. And the model is too strict at exactly those stages:
a measured run cleared stage 3 with an unupgraded `ar_m4` (110 DPS against the 143 this model
demands) and finished with 56% HP, because a boss stage ends when the boss dies and the street does
not have to be cleared.

So the campaign is clearable at today's prices, and the effort belongs somewhere other than doubling
gold or halving prices. If one number is worth touching it is the 87 gold stage 1 pays, which is the
only reason the first two stages are the closest to the edge.
