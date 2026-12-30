# Squad perks: what each hero brings to the squad

A deployed hero adds one named effect to the squad. The numbers live in `SQUAD_PERK_VALUES` in
`src/game/squadRoles.ts`, `aggregateSquadPerks` folds them together, and `heroPassive()` turns them into
the line the player reads. Duplicates do not stack: a perk is on or off, so a squad is a choice of
composition, not a count.

| Hero | Squad effect | Value |
| --- | --- | --- |
| Marcus | damage the squad's shots land on | +10% |
| Sara | squad HP restored on a pulse | +4% every 12s |
| Tarek | breach damage taken | -20% |
| Nour | damage against armour | +35% |
| Elena | damage against specialists (spitter, charger, bloater, brute) | +30% |

Marcus's was added on 30 Dec 2026. Until then he was the one hero with no squad effect: taking him as a
mate bought one more gun and nothing else, which the owner noticed when he asked what Marcus gave a squad
led by Elena. His `damageBonus` and `critBonus` are his own stats when he is the hero being played, and
his Airstrike is the hero's ultimate - neither transfers to the squad. The gate showed his ultimate
instead of a perk rather than print a line that would have been a lie.

The owner chose to give him a real perk and left the number to the reviewer, who proposed +10% squad
damage: the one effect a player can see change on every hit.

## If you are touching the table

- The label reads the constant, so retuning a value moves the text with it. `test:hero-passive` proves
  that by retuning the value and checking the line changes - a hardcoded copy of the number fails it.
- Every shipped hero must have a line. The fallback to the ultimate still exists for an id nobody ships,
  and is tested that way.
- `test:gate-copy` and the gate panel read `gateText`; a new label belongs in both languages there.
