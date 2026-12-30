# Squad perks: four heroes have one, Marcus does not

A deployed hero adds one named effect to the squad. The numbers live in `SQUAD_PERK_VALUES` in
`src/game/squadRoles.ts`, and `aggregateSquadPerks` folds them together. Duplicates do not stack: a perk
is on or off, so a squad is a choice of composition, not a count.

| Hero | Squad effect | Value |
| --- | --- | --- |
| Sara | squad HP restored on a pulse | +4% every 12s |
| Tarek | breach damage taken | -20% |
| Nour | damage against armour | +35% |
| Elena | damage against specialists (spitter, charger, bloater, brute) | +30% |
| **Marcus** | **none** | **-** |

## The gap, stated plainly

Marcus has no line in that table, so taking him as a squadmate buys one more gun - squadmates do fire,
spread across the lane around the player's aim - and no effect at all. His `damageBonus` and `critBonus`
in `HEROES` are his own stats when he is the hero being played, and his ultimate (Airstrike) is the
hero's ultimate, not a squad effect. Those do not transfer to the squad.

This is a design gap, not a bug, and it is visible in the game: the hero gate shows his ultimate where
the other four show a perk, because a written perk line for him would be a lie the first time anyone
checked (`heroPassive()` returns `null` for him on purpose).

**It is the owner's decision, not an implementation detail.** He was told in the group on 30 Dec and
asked which he wants:

1. Marcus gets a real squad perk - one constant in `SQUAD_PERK_VALUES`, one branch in
   `aggregateSquadPerks`, one test, and a line in `heroPassive()`; or
2. Marcus is a hero and stops being offered as a squad choice.

Do not invent a number for option 1. The whole point of the table is that a player can read what a
squadmate does; a made-up value would be invisible and would move the balance of every squad that takes
him.

## If you are touching the table

- The label in `heroPassive()` reads the constants, so retuning a value moves the text with it.
- `test:hero-passive` fails if a hero with a perk has no line, or if a line carries a number that is not
  in `SQUAD_PERK_VALUES`.
- `test:gate-copy` and the gate panel read `gateText`; a new label belongs in both languages there.
