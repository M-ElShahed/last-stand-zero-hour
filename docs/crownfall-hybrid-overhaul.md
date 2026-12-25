# Crownfall Hybrid Tower Defense + Action RPG Overhaul

## Product direction

Crownfall remains a controllable hero action game, but strategic defense becomes the primary win condition. The player moves and fights as the hero while choosing where to invest coins, protecting the central keep, and responding to distinct enemy lanes and wave compositions.

## Work delivered in this branch

- Added `CrownfallTactics.ts` as a rendering-independent home for lane routes and deterministic stage/wave pressure tuning.
- Added explicit left, center, and right enemy waypoint routes. Side lanes flank the central barricade; the center route approaches it directly.
- Added per-enemy route lane and waypoint progress in the Three.js engine.
- Restricted the existing central wall interception to the center lane so side-lane enemies do not get incorrectly trapped behind it.
- Replaced the old steep per-wave HP multiplier with a gentler stage/wave tuning curve and a separate damage/speed curve.
- Kept the current hero movement, auto-fire, ultimate, perks, progression, and save/leaderboard contracts intact.

## Follow-up implementation sequence

### 1. Defense-first combat loop
- Replace walk-over pads with an explicit build/upgrade interaction panel.
- Add six tower archetypes: Archer, Ballista, Mage, Cannon, Frost, and Watch.
- Add tower targeting policies: First, Strongest, and Closest.
- Add upgrade branches and readable range/coverage overlays.
- Make build choices and coin income meaningful trade-offs.

### 2. Enemy roles and counterplay
- Add Runner, Tank, Shield Bearer, Siege Ram, Assassin, Healer, and multi-phase Boss behaviors.
- Make each role counter a defense pattern, not simply add more HP.
- Add collision separation and robust route recovery when a blocker is destroyed.

### 3. Hero / commander layer
- Keep direct movement and weapon combat.
- Add cooldown-based tactical commands (reinforce, repair, rally/overdrive) alongside the existing ultimate.
- Tune hero damage so it supports towers rather than replacing them.

### 4. Readability and presentation
- Add lane markers, gate/barricade health, enemy role indicators, tower range previews, and clear build affordances.
- Improve environment silhouettes, tower models, hit feedback, projectile trails, and boss telegraphs.
- Profile mobile GPU cost before enabling expensive shadows/effects globally.

### 5. Validation
- Run `npm run build` and resolve TypeScript errors.
- Test each lane with and without the central wall.
- Test boss route, wall destruction, pause/resume, campaign victory, endless mode, hardcore mode, and profile persistence.
- Verify a low-cost early defense can survive early waves but cannot dominate every later composition.

## Balance guardrails

- Do not use HP inflation as the only difficulty lever.
- A single tower composition must not counter every enemy role.
- The hero should rescue a weak lane, not solo an entire wave.
- Side routes must remain navigable and visibly distinct.
- Keep all profile, leaderboard, mission, and reward schemas backward compatible unless a separate migration is designed.
