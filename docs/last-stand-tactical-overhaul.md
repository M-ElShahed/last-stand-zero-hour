# Last Stand: Tactical Zombie Survival Overhaul

Target branch: `feature/last-stand-tactical-survival-overhaul`

## Design direction

Move the combat loop toward a tactical survival shooter: players must read lanes, manage squad power, react to enemy archetypes, and choose safe or greedy tactical gates. The goal is pressure and counterplay, not simply larger zombie health bars.

## Implemented in this branch

### Gameplay and difficulty
- Added a pure tactical difficulty director that bounds pressure using stage/wave progression, run progress, health ratio, squad size, weapon DPS, and kill pace.
- Spawn cadence, cluster size, and alive-enemy ceiling now come from the director.
- Added deterministic enemy composition thresholds so later stages reliably introduce Chargers, Spitters, Bloaters, Shielders, and Brutes.
- Added horizontal crowd separation to reduce zombie overlap and improve target readability.
- Smoothed campaign HP scaling from 1.135x to 1.105x per stage and endless scaling from 1.15x to 1.12x per wave; pressure now comes more from pacing and enemy counters than extreme HP inflation.

### Visual readability
- Gate panels are less opaque, use tone-mapped-off emissive status strips, and have clearer positive/negative color coding.
- Gate posts have a subtle emissive edge to separate them from the road and enemy silhouettes.
- Chapter bosses now have distinct attack identities: Brute Ravager lane slams, Acid Matriarch persistent toxic zones, and Armored Juggernaut two-lane barrages.

### Performance and resource lifecycle
- Added device-aware initial pixel ratio and shadow-map sizing.
- Added a smoothed frame-time monitor that adjusts pixel ratio at a bounded interval.
- Added targeted disposal for transient combat geometry/material/texture resources when clearing a run, while protecting shared projectile/particle resources and pooled GLB rigs.

### Validation
- Added `npm run test:tactical` with regression coverage for bounded pressure, adaptive pacing, enemy composition, and crowd separation.
- Added GitHub Actions validation for the tactical tests and production build.

## Planned polish still requiring playtests

- Tune stage-by-stage weapon, perk, and hero balance against real play data.
- Add stage-specific encounter objectives and validate the new boss phases through campaign playtests.
- Validate gate visibility, enemy occlusion, and readability on actual phone screens.
- Profile GPU/heap behavior over repeated runs on low-, mid-, and high-tier devices.
- Confirm the new difficulty curve feels challenging without unfair rubber-banding.

## Validation policy

Passing automated tests and a production build do not replace real gameplay testing. Do not mark this pull request ready to merge until campaign stages, boss encounters, mobile controls, and repeated-run resource cleanup have been exercised in the game.
