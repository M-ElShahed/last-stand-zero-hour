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
- Validate the implemented stage objectives and boss phases through campaign playtests.
- Validate gate visibility, enemy occlusion, and readability on actual phone screens.
- Profile GPU/heap behavior over repeated runs on low-, mid-, and high-tier devices.
- Confirm the new difficulty curve feels challenging without unfair rubber-banding.

## Validation policy

Passing automated tests and a production build do not replace real gameplay testing. Do not mark this pull request ready to merge until campaign stages, boss encounters, mobile controls, and repeated-run resource cleanup have been exercised in the game.


## Phase 5 — Campaign objectives (implemented)
- Added a distinct optional side objective to each of the 15 campaign stages: kill quotas, squad-building milestones, survival challenges, or chapter/final boss takedowns.
- Objectives are shown in the in-run HUD with live progress and a completion state.
- Completing the optional objective grants +40 campaign gold on a successful stage clear; it does not block the main stage victory condition.
- Added automated coverage for all 15 objective definitions, progress bounds, and boss completion.
- These are deterministic gameplay objectives, not a substitute for hands-on campaign balancing and device playtesting.


## Phase 6 — Objective mode isolation and regression hardening
- The campaign side-objective HUD is now explicitly disabled in Endless mode, where campaign stage objectives and their gold bonus do not apply.
- Added boundary and saturation tests for all 15 objective definitions.


## Phase 7 — Objective completion feedback
- Added objective completion to the run-result payload so the post-run screen confirms whether the side objective was achieved.
- Clarified that the +40 Gold reward is paid only when the player also clears the stage.
- Expanded regression coverage to require unique bilingual titles and valid targets across all 15 campaign stages.


## Phase 8 — Skill-based campaign objective
- Replaced Stage 6's passive elapsed-time objective with an 8-kill streak challenge.
- Objective progress now consumes the run's best combo, rewarding accurate target prioritization and sustained firing instead of waiting for a timer.
- Added regression coverage for combo progress thresholds.


## Phase 9 — Chapter encounter pacing
- Added chapter-specific tactical-event pacing: Chapter 1 emphasizes readable gate choices, Chapter 2 mixes gates with explosive hazards and supply crates, and Chapter 3 increases event cadence and crate/obstacle pressure.
- Event intervals tighten by chapter while event probabilities remain normalized and deterministic selection is covered by tests.
- Existing first split-gate tutorial remains guaranteed in every run.


## Phase 11 — Objective reward contract

The optional objective reward is now isolated in `calculateObjectiveGoldBonus`. The +40 Gold reward is granted only when all three conditions hold: Campaign mode, a successful stage clear, and objective completion. Endless runs and failed campaign runs receive no side-objective bonus. Automated regression coverage exercises each branch of this rule.
