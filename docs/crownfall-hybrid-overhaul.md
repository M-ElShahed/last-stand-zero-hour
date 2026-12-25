# Crownfall Hybrid Tower Defense + Action RPG Overhaul

## Product direction

Crownfall is a hybrid defense game: the player directly controls a royal hero, but strategic defense construction and lane coverage decide whether the keep survives. The hero rescues weak fronts and activates tactical commands; the hero should not replace a functioning defense network.

## Implemented in this branch

### Tactical lanes and wave pressure
- Added a rendering-independent `CrownfallTactics.ts` module with explicit left, center, and right waypoint routes.
- Enemies track their lane and waypoint progress instead of marching directly toward the keep.
- Side routes flank the central barricade; the center lane engages it.
- Added gentle crowd separation so groups remain readable and do not stack into a single hidden mass.
- Reworked stage/wave tuning for HP, speed, damage, and spawn cadence while retaining late-stage scaling.

### Defense construction
- Replaced walk-over-only construction with a direct combat build panel.
- Added six ranged defense choices: Archer, Ballista, Mage, Cannon, Frost, and Watch.
- Added six ranged build slots plus the existing Barracks, Wall, and Gold Mill utility slots.
- Added three upgrade levels, per-tower range/damage/fire-rate profiles, and Power / Range / Rapid specialization paths.
- Added splash damage, frost slow, and piercing shots.
- Added First / Strongest / Closest targeting modes.
- Added distinct procedural silhouettes for Ballista, Mage, Cannon, Frost, and Watch towers.
- The build panel is collapsible to preserve mobile battlefield visibility.

### Enemy counterplay
- Added Runner, Tank, Assassin, and Healer enemy roles alongside Raider, Shield, Ram, and Boss.
- Runners pressure distant lanes with speed; Tanks absorb damage; Assassins hunt and downgrade ranged defenses; Healers restore nearby enemies.
- Bosses enter an enraged phase below half health, move faster, hit harder, and summon reinforcements.

### Commander actions
- Added Royal Rally: summons two veteran knights and temporarily overdrives towers.
- Added Keep Repair: restores a portion of keep health and repairs part of the central wall.
- Both commands have independent cooldowns and visible combat HUD controls.
- Reduced hero auto-fire and ultimate scaling so tower coverage and commander decisions matter more.

### Battlefield readability
- Added colored route guides and lane markers.
- Reworked the keep gate into a framed, illuminated entrance.
- Added distinct turret tops/projectile colors to make defense roles easier to identify.

### Compatibility
- No new player profile fields or Firestore migration is required.
- Existing hero, weapon, reward, mission, battle pass, leaderboard, and guest-save contracts remain unchanged.

## Production progress

- Added device-aware Three.js quality settings: lower antialiasing cost, a capped pixel ratio, and a smaller/faster shadow map on narrow or low-core devices. Desktop retains the higher-quality shadow path.
- Disabled browser touch gestures on the game canvas so drag-to-move input does not compete with page scrolling.
- Added gradual adaptive resolution scaling: sustained slow frames lower render pixel ratio in small steps, while sustained headroom restores quality up to the device-specific cap. This avoids abrupt quality changes and keeps the mobile GPU workload bounded.

### Combat VFX pass
- Added readable impact sparks on regular and critical hits, plus short colored trails behind projectiles.
- Reused shared particle/projectile geometries and cached materials to avoid allocating a new geometry/material for every projectile or particle.
- Capped active particles at 120 to bound transient GPU work on mobile; cached VFX resources are disposed with the engine.
- Activated enemy hit-reaction feedback with a short impact squash/pulse, fixing the previously unused hit-flash timer.
- Boss and Healer aura rings now animate; the boss aura intensifies and accelerates below 50% HP to make the enrage phase visible.


### Battlefield environment dressing
- Added low-poly rock clusters and kingdom-tinted shrubs along the battlefield perimeter to give the lanes more depth without cluttering the combat area.
- Added kingdom-colored approach pennants beside the keep and broken-stone road edging to better frame the playable routes.
- Reused shared rock/shrub geometries and materials across repeated props to keep the added scene cost bounded.
- These are procedural environment details, not a replacement for a professionally authored 3D environment/asset pack.

### Wave balance and boss readability
- Extracted deterministic enemy composition selection into `CrownfallTactics.ts` so wave counters can be tuned independently of rendering and random-number generation.
- Introduced Healers and Assassins earlier in the progression and increased their late-wave presence; Tanks, Runners, Shields, and Rams now enter at more deliberate roll thresholds.
- Added automated regression coverage for lane bounds, lane selection, enemy composition thresholds, and monotonic wave pressure.
- Added a visible expanding warning ring before an enraged Boss calls reinforcements, giving players time to react rather than receiving a surprise spawn.

### Runtime resource lifecycle
- Battlefield scene resources are now disposed when a run is cleared; transient enemy and ally meshes release their owned GPU resources when removed.
- Coin geometry/material are shared across drops and disposed with the engine, reducing repeated allocations during long endless runs.

## Remaining production work

1. Complete the current GitHub Actions run, which now executes `npm run test:crownfall` before the production build.
2. Play-test all six tower types and their three levels, all targeting modes, and mixed compositions.
3. Test Assassin behavior when every ranged tower is destroyed, Healer healing at full/partial health, and the Boss reinforcement warning/attack cycle.
4. Test side and center lanes with the wall built, damaged, and destroyed.
5. Tune tower costs and wave composition using actual early, mid, late, endless, and hardcore play sessions.
6. Profile actual mobile GPU/CPU frame times on representative devices and adjust quality thresholds from measurements.
7. Replace or augment procedural environment details with authored kingdom assets and review character animation quality.

## Balance guardrails

- Do not use HP inflation as the only difficulty lever.
- Every tower role should have a clear strength and a counter.
- The hero should rescue a weak lane, not solo an entire wave.
- Healers and Assassins must create target-priority decisions, not unavoidable punishment.
- Side routes must remain navigable and visually distinct.
- Keep profile, leaderboard, mission, and reward schemas backward compatible unless a separate migration is designed.
