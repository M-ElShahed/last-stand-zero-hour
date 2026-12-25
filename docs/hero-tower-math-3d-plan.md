# Hero Tower Math 3D — Production Plan

> **Status:** Approved concept / implementation blueprint  
> **Platform:** AdGames Hub  
> **Target stack:** React 19, TypeScript, Three.js, Vite, Firebase  
> **Target orientation:** Portrait-first, responsive landscape support  
> **Dependency:** Reuse the CC0 GLB library proposed in PR #3 (`feature/shared-3d-asset-library`). This plan does not duplicate those binary assets.

## 1. Product direction

Build a polished 3D number-combat runner with a clear fantasy-castle identity. The player controls a hero who moves through a vertical tower route, chooses mathematical gates, recruits/absorbs power, fights enemies whose strength is visible above their heads, and reaches a treasure chamber. The core fantasy is **"make smart number choices, become powerful, defeat the tower guardian, claim the treasure."**

The game must preserve the instant readability of the mobile-ad concept while adding meaningful decisions, responsive controls, satisfying combat feedback, and a progression loop that earns repeat sessions. It must not become a worksheet or a passive auto-runner.

### Core session
- 2–4 minute stages, one-thumb steering.
- The hero advances automatically; the player steers left/right between lanes and makes gate/enemy choices.
- Each choice changes the hero's squad/power value immediately and visibly.
- Combat resolves from clear power comparisons, with a short readable impact sequence.
- A stage ends with a guardian encounter and a treasure/reward moment.

## 2. Core gameplay loop

1. **Read:** Show the hero's current power and the next choice before the player reaches it.
2. **Choose:** Steer through one of two/three gates (examples: +20, ×2, −10, ÷2, +25%).
3. **Build:** Recruit allies, collect multipliers, or gain temporary buffs.
4. **Evaluate:** Compare the squad's effective power with an enemy group. Stronger choices can be bypassed or challenged for bonus loot.
5. **Fight:** Trigger readable melee/ranged attacks, enemy hit reactions, knockback, defeat and reward feedback.
6. **Climb:** Reach a new tower floor with a harder combination of gates, hazards and enemy formations.
7. **Boss & reward:** Defeat the floor guardian, open the chest, earn stars/coins/XP and unlock the next floor.

### Player controls
- Drag / touch horizontal steering, with keyboard A/D and arrow-key support for desktop.
- Optional tap-to-select lane on accessibility mode.
- No mandatory precision timing on small buttons while the hero is moving.
- Pause, resume, restart and exit-to-Hub controls.
- Haptics/audio are optional and respect the platform sound setting.

### Number rules
- Gate operations: addition, subtraction, multiplication, division, percentage boost, recruit count and shield/health bonuses.
- Display exact before/after values; clamp values to documented safe ranges and never allow NaN, Infinity or negative squad counts.
- Multiplication/division gates are introduced after the player has learned addition/subtraction.
- Division rounds using a single documented rule (floor for squad count); the UI previews the resulting value.
- Enemy power is a readable integer with a role icon; boss health is shown separately from squad power.
- Avoid unavoidable loss gates: always provide a fair alternative route, and telegraph high-risk rewards.

## 3. Stage and difficulty structure

### Campaign
- 30 stages across 5 themed towers, 6 stages per tower.
- Tower 1 — Greenkeep: onboarding, addition/subtraction, basic goblins.
- Tower 2 — Ember Spire: multiplication, fire hazards, armored enemies.
- Tower 3 — Frosthold: division, slow zones, split-lane decisions.
- Tower 4 — Storm Citadel: percentage boosts, moving gates, ranged enemies.
- Tower 5 — Dragon Crown: mixed operations, elite waves and multi-phase boss.
- Each tower ends with a distinct guardian arena, victory animation and unlock reward.

### Difficulty model
- Stage difficulty is driven by expected player power, not only stage number.
- Introduce one new mechanic at a time, then combine known mechanics.
- Gate pairs are generated from validated templates with a guaranteed viable path.
- Enemy power grows in controlled bands; optional elite encounters provide higher rewards.
- Bosses use 2–3 clearly telegraphed attacks, recovery windows and a visible phase change.
- Add Endless Tower only after campaign balance is stable.

### Stars and performance
- 1 star: clear the stage.
- 2 stars: clear while retaining at least the stage's target squad/health threshold.
- 3 stars: clear the optional challenge condition (e.g. collect all marked treasure, defeat the elite, or finish under a target time).
- No pay-to-win progression; all gameplay upgrades are earnable.

## 4. Combat and progression

### Enemy roster
- Goblin Scout: low power, fast, teaches basic comparisons.
- Orc Brute: high health, slow, rewards building power first.
- Shield Guard: front-facing mitigation; flank or use a piercing bonus.
- Archer: ranged pressure with a visible attack telegraph.
- Splitter: divides into two weaker units when defeated.
- Tower Guardian: boss with phases, adds and a large health bar.

### Hero and squad
- One launch hero with cosmetic unlocks; add hero variants only after the core loop is proven.
- Recruited allies visibly follow the hero and contribute to the squad power value.
- Squad visuals use instancing/LOD and a hard cap to protect mobile performance.
- Upgrade tracks: starting power, recruit bonus, shield duration, coin bonus and one active ability.
- Active ability examples: Royal Charge (short damage burst), Arcane Surge (temporary multiplier), Guardian Shield (absorb one hit).

### Meta progression
- Coins, stars, player XP and tower keys.
- Upgrade costs scale predictably and are previewed before purchase.
- Daily missions: clear stages, choose operation gates, defeat enemy roles, open chests.
- Login streaks and leaderboards use existing AdGames shared account/profile conventions.
- Guest progress is saved locally and reconciled after sign-in; cloud save is added without changing existing game profile schemas until reviewed.

## 5. 3D art direction

**Style:** colorful stylized low-poly fantasy with premium lighting, strong silhouettes, readable materials and bright operation gates. Use a consistent palette per tower. The camera is a slightly elevated third-person chase camera with enough forward visibility to preview the next decision.

### Existing CC0 GLBs to reuse (from PR #3)
All listed assets are in the proposed shared asset branch and are not yet assumed to be present on `main`. Preserve their original Kenney license files.

| Gameplay use | Asset path |
|---|---|
| Hero placeholder / friendly unit base | `/assets/3d/crownfall/kenney/mini-dungeon/character-human.glb` |
| Goblin/orc enemy base | `/assets/3d/crownfall/kenney/mini-dungeon/character-orc.glb` |
| Archer enemy / ranged ally | `/assets/3d/crownfall/kenney/mini-forest/character-archer.glb` |
| Bow prop | `/assets/3d/crownfall/kenney/mini-forest/weapon-bow.glb` |
| Sword and shield props | `/assets/3d/crownfall/kenney/mini-dungeon/weapon-sword.glb`, `shield-round.glb` |
| Treasure reward | `/assets/3d/crownfall/kenney/mini-dungeon/chest.glb` |
| Health / buff pickup | `/assets/3d/crownfall/kenney/mini-dungeon/potion.glb` |
| Tower floors and vertical architecture | `/assets/3d/crownfall/kenney/castle-kit/tower-base.glb`, `tower-square.glb`, `tower-hexagon-mid.glb`, `tower-hexagon-roof.glb`, `tower-square-top.glb` |
| Modular paths / bridges | `bridge-straight.glb`, `bridge-draw.glb`, `stairs-stone.glb` in the castle-kit folder |
| Walls / gate frames | `wall.glb`, `wall-corner.glb`, `gate.glb`, `metal-gate.glb` in the castle-kit folder |
| Background dressing | `tree-large.glb`, `rocks-large.glb`, `rocks-small.glb`, `ground.glb` in the castle-kit folder |

### New assets to source or author
These are gaps, not assets claimed to exist:
- Hero hero-quality GLB with idle/run/attack/victory animations (one base rig; cosmetic variants via materials/accessories).
- 4 additional enemy variants: shield brute, archer, splitter and guardian. Prefer one shared rig with modular armor/material variants.
- One dragon/guardian boss GLB with idle, telegraph, attack, hit and defeat clips.
- Gate frames with operation-specific emissive symbols (+, −, ×, ÷, %) and number plates. Build these procedurally in Three.js if a suitable licensed model is not found.
- Tower-specific environment kits: banners, crystals, braziers, ice pillars, storm pylons and treasure props. Reuse modular castle pieces and build low-cost procedural dressing first.
- VFX sprites/textures: hit flash, magic burst, shield pulse, gate activation, coin sparkle and boss warning decal. These can be procedural shader/geometry effects; no paid packs required for the first playable milestone.

### Asset acceptance checklist
- GLB only for runtime models; preserve source/license/author metadata in the manifest.
- Verify scale, forward axis, pivot, normals, texture references and animation clips.
- Target mobile-friendly texture sizes; compress textures and geometry where practical.
- Reuse loaded GLTF scenes and shared materials/geometries; clone safely.
- Keep one hero, one enemy archetype and one tower kit loaded for the first playable slice; lazy-load later tower themes.
- Add fallbacks so a missing model never blocks a stage.
- Do not bundle external assets until the license and source are verified.

## 6. Scene, camera and rendering

- Three.js scene with fog, hemisphere/ambient fill, one main directional light and baked-style ambient shading.
- Portrait-first camera: hero lower-middle, next gate/enemy choice in the upper third.
- Smooth camera follow with bounded look-ahead; no camera shake that obscures gate labels.
- Shadow quality adapts to device capability; prefer baked/contact shadows on low-end devices.
- Use instanced meshes for repeated floor pieces, coins, crowd members and environment props.
- Object pools for projectiles, hit sparks and pickups; dispose scene resources on exit.
- Adaptive pixel ratio and capped DPR; pause rendering when tab/app is hidden.
- Maintain readable silhouettes and operation text at small mobile screen sizes.

## 7. Audio and feedback

- Distinct sounds for gate choice, recruit, enemy hit, enemy defeat, chest open, boss warning and stage clear.
- Short camera/impact response on major events only; no prolonged screen shake.
- Number changes animate from old to new value and use color-coded gain/loss.
- Boss attacks show a floor decal/cone/line warning before damage.
- Every damage source has a visible cause; no invisible health loss.

## 8. AdGames Hub integration

- Add `hero-tower-math` to `PlayableGameId` and set its catalog entry to playable.
- Lazy-load the game from `App.tsx`; keep the game code split from the Hub.
- Implement the existing `GameShellProps` contract and return-to-Hub behavior.
- Add game-specific profile persistence only after defining a narrow typed schema; keep shared platform XP/run completion compatible.
- Add game ID to bug-report context safely (extend the union intentionally).
- Use the existing language state for Arabic/English and honor RTL in menus/HUD.
- Keep the game self-contained under `src/games/hero-tower-math/`; do not couple it to Crownfall internals.

## 9. Proposed implementation phases

1. **Foundation & design lock:** define game data, operation math, deterministic gate templates, stage schema, input contract and test fixtures.
2. **Vertical slice:** one Greenkeep stage, one hero, two gates per choice, one goblin, one treasure chest, working win/loss/restart loop.
3. **3D scene pass:** import and validate shared GLBs, add camera, tower geometry, lighting, gate materials, crowd visuals and fallback primitives.
4. **Combat & enemy roster:** add squad contribution, enemy roles, attack telegraphs, hit reactions, boss arena and readable defeat feedback.
5. **Campaign:** build all 30 stages, 5 tower themes, boss encounters, star conditions and difficulty validation.
6. **Meta & Hub:** coins, upgrades, missions, local/cloud saves, leaderboards, shared XP, Arabic/English and Hub integration.
7. **Polish & performance:** sound, VFX, touch/accessibility, low-end device scaling, cleanup and memory profiling.
8. **Release gate:** automated math/template tests, build, mobile browser QA, stage balance pass, save/reconnect QA and no-regression Hub smoke test.

## 10. Quality gates and tests

- Unit tests for all operations, rounding, overflow guards and invalid values.
- Property tests for gate templates: at least one viable route and no invalid resulting squad count.
- Deterministic stage tests for enemy power bands, boss thresholds and reward totals.
- Input tests for touch drag, pointer cancel, keyboard and pause/resume.
- Regression test that exiting the game restores the Hub and does not leave animation loops or audio running.
- Build and TypeScript checks before every PR update.
- Real-device tests at low/medium/high capability; verify readable number labels and stable frame pacing.
- Save tests for guest -> authenticated reconciliation and reconnect conflict handling.

## 11. Definition of done

- A new player understands the core choice loop within the first 20 seconds.
- The first 3 stages teach mechanics without unavoidable failure.
- A normal stage lasts 2–4 minutes and contains multiple meaningful decisions.
- Every gate shows its exact result before the player commits.
- Every enemy attack and boss phase is telegraphed.
- Campaign has 30 playable stages and 5 visually distinct towers.
- All reused/new assets have verified provenance and licenses.
- Mobile performance, input, save behavior and Hub navigation pass the release checklist.
- No existing game or shared account flow regresses.


---

## 12. Implementation progress (PR #4)

The first playable implementation slice is now included on this PR branch:

- Added a dedicated lazy-loaded `src/games/hero-tower-math/` game package.
- Added safe arithmetic, exact gate previews, combat resolution and deterministic 30-floor / 5-tower campaign data.
- Added a portrait-first Three.js scene with a procedural fantasy hero, a following squad, ten paired choice gates, three lane-based spike hazards, five distinct procedural tower environments, a themed enemy/guardian encounter, a pulsing boss-attack telegraph and a treasure finale.
- Added drag, keyboard and explicit left/right lane controls, pause/resume, stage results, stars, coins and three upgrade tracks.
- Added guest local persistence plus authenticated Firebase cloud save in the separate `heroTowerProfiles` collection. Firestore rules validate owner-scoped profile shape, daily mission progress and the 30-floor stage-star map.
- Added three daily missions with claimable coin rewards, daily reset and cross-device progress sync.
- Added a public, privacy-limited Hero Tower leaderboard ranked by highest floor or campaign stars, with owner-only writes.
- Registered the game as playable in AdGames Hub, added platform XP completion, Hub progress display and bug-report/telemetry game ID support.
- Added arithmetic/campaign/combat tests and a GitHub Actions workflow that runs those tests, the existing Crownfall regression suite and the production build.

### Remaining release work

This is a playable foundation, not a release-complete implementation of every item in the design. The following still require dedicated implementation and QA:
- Distinct animated rigs and attack/telegraph/hit/death animation sets for the full enemy roster and bosses.
- Real multi-phase boss combat, elite side encounters, hazard interactions and meaningful optional challenge conditions.
- High-fidelity licensed environment/character model sets, full VFX and animation blending; the current five towers already have distinct procedural dressing and color palettes.
- Daily streak rewards are supplied by the existing platform-wide daily reward system; game-specific streak bonuses are still unimplemented.
- Difficulty tuning from playtests, accessibility review, low-end Android profiling and cross-device QA.
- Merge/verify the shared Kenney GLB asset PR (#3); the scene uses its character paths when available and falls back to the existing soldier model / procedural meshes if the shared assets are not yet on the deployed branch.

Do not mark this game release-ready until the above release work and the automated build/test checks pass.
