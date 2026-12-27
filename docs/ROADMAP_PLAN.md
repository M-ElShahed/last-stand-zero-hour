# AdGames Hub & Flagship Games — Master Execution Roadmap (v2.0)

This document is the **Single Source of Truth** for the multi-agent development workflow across **Antigravity**, **Instinct**, the **Local Orchestrator Agent**, and the **Project Owner (Creative Director & Playtester)**.

> **Active Roster Update:** Manus has been removed from the workflow. All engineering, architecture, shared Hub infrastructure, and flagship game development are executed exclusively by **Antigravity** and **Instinct** under strict zero-overlap file ownership.

---

## 1. Strategic Vision & Product Direction

Our goal is to elevate **AdGames** from an early multi-game prototype into a **real, polished, mobile-first 3D game hub** (`390x844` portrait primary, desktop-ready, full AR/EN bilingual parity) by focusing relentlessly on **one flagship at a time** while building reusable Hub infrastructure:

1. **Focused Hub Presentation:**
   - **Last Stand: Zero Hour** is the primary flagship (large Hero Banner at top of Hub).
   - **Crownfall: King's Stand** remains playable below as a secondary card marked **`Beta / Early Access`** and is **code-frozen** until Last Stand V1.0 clears the Strict Quality Gate.
   - The remaining 4 games (`hero-tower-math`, `crowd-clash`, `pull-the-pin`, `bridge-sniper`) stay preserved in `src/games/` (not deleted) but are locked as **`Coming Soon`** (`playable: false`) in a clean 2×2 grid for **everyone including Admins** until their roadmap phase arrives.
2. **Hub-First Reusable Core (`src/shared/`):**
   - Every foundational system (Real SFX Audio Engine, VFX & Juice Toolkit, Interactive 2D World Map Component, Telemetry & FPS Monitor, Graphics Presets, Asset Preload Gate) is built once in `src/shared/` so `Crownfall` and every future Hub game inherit real-game polish immediately.
3. **Last Stand V1.0 — World Liberation Campaign (Africa First):**
   - **Core Identity:** Crisp **Squad Lane Shooter** (left/right movement, 5-hero squad formation, hybrid tactical gates, manual reload & armor plating, punchy combat feel).
   - **World Liberation Map:** A full global 2D interactive map (SVG/Canvas) showing dozens of cities across continents — all initially **locked**. We unlock the world region-by-region, starting with **Region 1: Africa (5 handcrafted cities + Africa Liberation Boss)** + **Endless Mode** for V1.0, designed on a scalable data-driven region architecture so Europe, Middle East, Asia, and the Americas can be added seamlessly in future updates.
   - **5-Hero Progression & Loadouts:** Players start with **1 Hero (`Marcus`)** and unlock the remaining **4 Heroes** (`Elena`, `Tarek`, `Sara`, plus a **5th specialist hero**) in **any order** using earned Coins. Each hero has a signature weapon and **2 upgradeable attachment slots** (e.g., extended mag, piercing/cryo rounds, crit optic) purchased and upgraded with Coins.
   - **Real Audio & Cohesive Visuals:** Replace purely procedural audio with real CC0/MIT SFX packs (`< 1.5 MB` compressed OGG/MP3) and art-consistent compressed zombie `.glb` models (WebP → Meshopt).

---

## 2. Work-Stream Ownership (Zero File Overlap)

To prevent merge conflicts during parallel execution, every wave enforces strict domain ownership:

| Stream | Owner | Owned Paths |
|---|---|---|
| **Stream A — Platform, Hub & Shared Core** | **Antigravity** | `src/platform/AdGamesHub.tsx`, `src/platform/registry.ts`, `src/platform/types.ts`, `src/shared/audio/*`, `src/shared/three/vfx.ts`, `src/shared/map/*`, `src/shared/ui/*`, `src/telemetry.ts`, `public/audio/**`, `docs/ROADMAP_PLAN.md` |
| **Stream B — Flagship Game (`Last Stand`, then `Crownfall`)** | **Instinct** | `src/game/*`, `src/games/last-stand/*`, `public/models/**`, `public/sw.js`, `public/asset-manifest.json`, `scripts/build-asset-manifest.mjs`, `scripts/test-*`, `server.js` |
| **Orchestration & PR Review** | **Local Agent** | Assigns waves, enforces the PR Contract, reviews diffs, requests fixes, and merges verified PRs onto `main` |
| **Final Gate & Deploy** | **Antigravity** | Runs final verification on `main` and deploys `last-stand-action` to Google Cloud Run (`europe-west2`) |
| **Creative Direction & Playtest Gate** | **Project Owner** | Reviews visual/audio direction and runs real-device mobile playtests on batched milestones |

> **Shared files (`src/App.tsx`, `src/styles.css`, `src/firebase.ts`, `firestore.rules`, `package.json`)** must **NEVER** be modified concurrently by both streams. Only one explicitly designated PR per wave may touch a shared file.

---

## 3. Mandatory PR Contract & Delivery Rhythm

### PR Contract (Every PR by Antigravity or Instinct)
1. **Base branch:** Always branch from latest `main` and target `main` directly.
2. **Single responsibility:** One PR = one clear feature, refactor, or fix. Never mix unrelated tweaks into a refactor or infra PR.
3. **File boundary compliance:** Touch only files within your assigned stream (unless explicitly designated for a shared file).
4. **Automated verification:** Must pass locally before merge:
   - `npm run test:all`
   - `npm run typecheck`
   - `npm run build`
5. **Honest verification report:** State clearly what was verified visually at mobile portrait (`390x844`) vs. unit tests/build only.
6. **3D & Asset discipline:**
   - Verify 3D coordinates (`x, y, z`) match hitboxes and visual trajectories.
   - `.glb` compression pipeline: **WebP texture compression first**, **Meshopt geometry compression second**, verified with `MeshoptDecoder` and zero console decode warnings.
   - Audio assets: **CC0 / MIT licensed only**, compressed OGG/MP3, total audio bundle strictly **`< 1.5 MB`**, with attribution documented in `public/audio/LICENSE.txt`.

### Batched Deploy & Playtest Rhythm
- We batch **2–3 completed waves** onto `main` before triggering a consolidated **Cloud Run Deploy** (`last-stand-action`, `europe-west2`) and a major real-device mobile playtest by the Project Owner.
- Any P0/P1 regressions found during playtesting are fixed in a focused hotfix wave before starting the next milestone.

---

## 4. Execution Phases & Waves

### Phase 0 — Completed Foundation (Done on `main`)
- [x] Persistent local asset cache (`public/sw.js`, `src/platform/assetCache.ts`, `src/shared/ui/AssetPreloadGate.tsx`, immutable headers in `server.js`).
- [x] Graphics quality tiers (`src/platform/graphicsSettings.ts`) & shader pre-warming.
- [x] Last Stand camera framing, unbleached `zombie.glb`, bone-anchored archetype props, magazine/reload/armor plating, and removal of mid-run perk picker cards.
- [x] Crownfall compressed assets & map framing (now **frozen** in Beta until Last Stand V1.0 completes).

---

### Phase 1 — Hub Rework & Shared Core Systems (Batch 1: Waves 1–2)
*Goal: Present a clean, credible Hub immediately and lay down the reusable Audio, VFX, and World Map engines in `src/shared/` while Instinct refactors `GameEngine.ts` cleanly.*

#### Wave 1 (Parallel — Zero Overlap)
- **[Antigravity] PR 1A (`feat/hub-rework-focus`) — Hub Rework & `Coming Soon` Lock**
  - Designated shared-file PR for `src/App.tsx` and Hub CSS in `src/styles.css`.
  - Redesign `src/platform/AdGamesHub.tsx` for mobile-first (`390x844`) with AR/EN parity:
    - Large **Featured Hero Banner** at top for **Last Stand: Zero Hour** (cover art, Play CTA, live liberation progress/stage).
    - Compact secondary card below for **Crownfall: King's Stand** with a clear **`BETA / EARLY ACCESS`** (`نسخة تجريبية`) badge.
    - Clean **2×2 `Coming Soon` grid** at the bottom for `hero-tower-math`, `crowd-clash`, `pull-the-pin`, and `bridge-sniper` (locked cards, zero click-through).
  - Flip `playable: false` for all 4 locked games in `src/platform/registry.ts` and block direct launch/routing in `src/App.tsx` for **all users including Admins** (source code remains untouched under `src/games/`).
- **[Instinct] PR 1B (`refactor/last-stand-engine-modularize`) — Modularize `GameEngine.ts` (3,088 lines)**
  - Pure non-behavioral architectural refactor of `src/game/GameEngine.ts` into clean, testable modules under `src/game/engine/`:
    - `CameraRig.ts` (camera framing, smooth follow, screen shake hook)
    - `SquadFormation.ts` (1–5 hero formation positioning & animation sync)
    - `CombatSystem.ts` (weapon fire, recoil, reload, projectiles, hit detection)
    - `EnemySystem.ts` (spawning, pooling, archetype behaviors, knockback/hit reactions)
    - `GateHazardSystem.ts` (tactical gates, barrels, crates, lane triggers)
    - `HudBridge.ts` (throttled state snapshots to React)
  - Must preserve 100% existing gameplay behavior and pass all tests (`npm run test:all && npm run typecheck && npm run build`).

#### Wave 2 (Parallel — Zero Overlap)
- **[Antigravity] PR 2A (`feat/shared-real-audio-engine`) — Shared Real SFX Audio Engine (`src/shared/audio/`)**
  - Build a reusable `HubAudioEngine` in `src/shared/audio/` supporting:
    - Real decoded `AudioBuffer` SFX playback with pooling, pitch/gain micro-variation (prevents "machine-gun" robotic repetition), voice limiting, and ambient loops.
    - Separate SFX & Ambience volume/mute controls persisted in `localStorage`.
    - Graceful fallback if audio decode fails or user hasn't interacted yet.
  - Bundle a curated **CC0/MIT SFX pack** under `public/audio/last-stand/` (AR, SMG, Shotgun, Sniper shots, reload clicks, flesh/armor hits, zombie groans/deaths, explosions, gate chime, UI clicks, subtle urban wind ambience) strictly **`< 1.5 MB` total** with `public/audio/LICENSE.txt`.
- **[Antigravity] PR 2B (`feat/shared-vfx-and-telemetry`) — Shared VFX/Juice Toolkit & FPS Telemetry**
  - Expand `src/shared/three/vfx.ts` with pooled impact sparks, muzzle flash bursts, blood/acid/armor hit particles, ground decals, hit-stop timer helper, and damped camera-shake controller.
  - Extend `src/telemetry.ts` with lightweight client-side FPS sampling (p50/p10 frame rate), asset-load timing, and run outcome hooks (death stage, session duration) with zero per-frame allocation overhead.
- **[Instinct] PR 2C (`feat/last-stand-5-hero-slots-and-5th-hero`) — 5-Hero Roster, Start-With-1 Economy & 5th Specialist Hero**
  - Add a **5th specialist hero** (e.g., Pyro/Cryo or Demolitions specialist) to `src/game/data.ts` alongside `Marcus`, `Elena`, `Tarek`, and `Sara`.
  - Replace temporary `+2 / x2 Squad` clone-spawning with a persistent **5-Hero Squad** formation:
    - Players start with **1 unlocked Hero (`Marcus`)**.
    - Players can unlock the other **4 Heroes in any order** using earned Coins (escalating prices, distinct roles).
    - Render the active 1–5 unlocked heroes in `SquadFormation.ts` with fixed draw-call budget and synchronized animations (zero foot-sliding).
  - Designated shared-file update to `src/firebase.ts` / `firestore.rules` (if cloud save schema needs new fields for squad loadout/attachments), audited via `firebase-rules-auditor` if rules change.

> **Milestone Deploy #1 (After Wave 2):** Antigravity deploys `main` to Cloud Run → Project Owner playtests the reworked Hub, modularized Last Stand, 5-Hero Squad start-with-1 flow, and real SFX readiness on mobile.

---

### Phase 2 — World Liberation Map, Hero Attachments & Combat Depth (Batch 2: Waves 3–4)
*Goal: Deliver the global liberation fantasy (starting with 5 handcrafted Africa cities), hero weapon attachments, tactical gates, and cohesive zombie visuals.*

#### Wave 3 (Parallel — Zero Overlap)
- **[Antigravity] PR 3A (`feat/shared-world-map-component`) — Reusable Interactive 2D World Map (`src/shared/map/`)**
  - Build a crisp, mobile-first **2D SVG/Canvas Interactive World Map** component in `src/shared/map/WorldMap.tsx` (reusable across Hub games):
    - Displays the **full world** with multiple continents and dozens of city checkpoints — all initially **locked** (subtle dark/locked nodes with continent labels & "Locked / Next Region" indicators).
    - Supports smooth pan/zoom or continent focus, glowing liberation route lines between checkpoints, pulsing red infected beacons, green liberated checkmarks, and a boss skull marker on regional capitals.
    - Full AR/EN localization and zero 3D GPU overhead.
- **[Instinct] PR 3B (`feat/last-stand-hero-attachments-skills`) — Hero Attachments (2 Slots/Hero) + Distinct Skills + Hybrid Tactical Gates**
  - Implement **Per-Hero Loadout & 2 Attachment Slots** in `src/game/data.ts` and `LastStandGame.tsx`:
    - Each hero keeps their signature weapon and has **2 attachment slots** (e.g., Slot 1: Magazine / Barrel — Extended Mag, Rapid Bolt, Heavy Barrel; Slot 2: Tactical Mod / Optic — Piercing Rounds, Cryo Rounds, Crit Optic) bought and upgraded with Coins.
    - Attachments visibly and measurably affect combat (mag size, reload speed, fire rate, pierce, slow, crit feel).
  - Wire distinct active/passive hero tactical skills for all 5 heroes.
  - Convert road gates into **Hybrid Tactical Gates**: Squad Buffs (`+Fire Rate`, `+Crit`, `Pierce`, `Cryo Rounds`), **Skill Overdrive / Charge**, temporary heavy-weapon drops, and **shootable/convertible risk-reward gates**.

#### Wave 4 (Parallel — Zero Overlap)
- **[Instinct] PR 4A (`feat/last-stand-africa-world-campaign`) — Region 1: Africa (5 Handcrafted Cities + Liberation Boss)**
  - Wire `src/shared/map/WorldMap.tsx` into `LastStandGame.tsx` as the primary Campaign screen (replacing the flat stage grid for Campaign while keeping Endless Mode accessible).
  - Define scalable `WorldRegionDef` & `CityCheckpointDef` schemas supporting future continents/dozens of cities.
  - Handcraft **Region 1: Africa (5 distinct checkpoints)** with escalating enemy composition, environmental variety (lighting, sky/fog, road props, interactive explosive barrels/wrecks), and a telegraphed **Africa Liberation Boss** on City 5:
    1. **Cairo Outskirts** (Onboarding & gate readability, daylight dust haze)
    2. **Alexandria Port** (Coastal overcast, Runners & explosive barrels)
    3. **Khartoum Highway** (Sunset ambush, Shielders & Bloaters introduced)
    4. **Nairobi Overpass** (Dusk rain/storm atmosphere, Chargers & multi-lane pressure)
    5. **Johannesburg Citadel (Liberation Boss)** (Night searchlights, full archetype counterplay + multi-phase telegraphed Boss)
  - Show Europe, Middle East, Asia, and Americas on the map as **locked upcoming regions** ready for post-V1 content drops.
- **[Instinct] PR 4B (`feat/last-stand-cohesive-zombies-and-audio-wire`) — Cohesive Zombie Models + Real SFX & Shared VFX Integration**
  - Curate and integrate **3–4 art-consistent zombie `.glb` models** (Walker, Sprinter, Heavy Brute, Regional Boss) matching `zombie.glb` & hero realism, compressed **WebP → Meshopt** and registered in `public/asset-manifest.json` + SW cache.
  - Wire `src/shared/audio/HubAudioEngine` (real SFX) and `src/shared/three/vfx.ts` (hit-stop on crits/boss kills, camera recoil/shake, impact particles, muzzle flash, danger proximity cue) throughout `LastStand`.
  - Keep `src/game/sound.ts` only as a thin adapter/fallback to `HubAudioEngine`.

> **Milestone Deploy #2 (After Wave 4):** Antigravity deploys `main` to Cloud Run → Project Owner plays through the entire Africa 5-city World Map campaign, tests hero unlocking (1 → 5), weapon attachments, real SFX, and combat feel on mobile.

---

### Phase 3 — Last Stand V1.0 Polish & Strict Quality Gate (Batch 3: Wave 5)
*Goal: Eliminate every rough edge discovered in Playtest #2 and pass the Strict V1.0 Gate before unfreezing Crownfall.*

#### Wave 5 (Polish, Balancing & Verification)
- **[Instinct] PR 5A (`polish/last-stand-v1-balance-and-feel`) — Economy, Pacing & Playtest Polish**
  - Tune Coin earn rates vs. Hero unlock prices and Attachment upgrade costs across Cities 1–5 + Endless so progression feels rewarding without grinding walls.
  - Polish animation blending, hitbox precision, mobile touch responsiveness, UI spacing at `390x844`, and chapter lighting/contrast based on Playtest #2 feedback.
  - Remove any leftover dead code or unused procedural fallbacks.
- **[Antigravity] PR 5B (`chore/v1-quality-gate-audit`) — Performance & Asset Audit**
  - Verify audio bundle size `< 1.5 MB`, `.glb` decode cleanliness, SW cache hit speed, and telemetry FPS readings across Low/Medium/High presets.

### Strict V1.0 Quality Gate (Mandatory Before Moving to Crownfall)
`Last Stand V1.0` is **NOT** declared complete until **all 5 gates pass**:
1. **Mobile Performance:** Sustained **`≥ 50 FPS`** on mid-tier mobile (Medium graphics preset) across Cities 1–5 and Endless.
2. **Audio Budget:** Total compressed SFX/ambience pack strictly **`< 1.5 MB`** with zero clipping or missing cues.
3. **Zero Runtime Errors:** Zero Console errors, zero WebGL warnings, zero `MeshoptDecoder` / SW cache errors.
4. **Automated Suite Green:** `npm run test:all && npm run typecheck && npm run build` all pass on `main`.
5. **Owner Playtest Sign-Off:** Project Owner completes a real mobile playthrough of all **5 Africa cities + Boss** and approves gameplay feel, audio, readability, and progression.

---

### Phase 4 — Crownfall Overhaul (Post–Last Stand V1.0)
*Unlocks ONLY after Last Stand V1.0 clears the Strict Quality Gate.*
- Remove the `Beta / Early Access` badge on Crownfall once its overhaul ships.
- Reuse every shared Hub system already built by Antigravity: `HubAudioEngine` (with a medieval CC0/MIT SFX pack `< 1.5 MB`), `src/shared/three/vfx.ts`, `src/shared/map/WorldMap.tsx` (Kingdom Campaign Map), `graphicsSettings.ts`, and `telemetry.ts`.
- Follow the exact same discipline:
  1. Modularize `CrownfallEngine.ts` if needed.
  2. Active King synergies (tower overcharge + active abilities) & distinct stage bosses.
  3. 15-stage balance pass with flyers/armor counters + real medieval SFX & VFX.
  4. Strict Quality Gate & Owner Playtest Sign-Off.

---

### Phase 5 — World Expansion & Future Hub Games
*Once both flagships (`Last Stand` & `Crownfall`) are live at V1.0 quality:*
1. **Last Stand World Expansion:** Unlock new continents on `WorldMap` (Region 2: Europe, Region 3: Middle East, Region 4: East Asia, Region 5: Americas) using the data-driven `WorldRegionDef` pipeline — adding dozens of new cities without engine rewrites.
2. **Unlocking `Coming Soon` Hub Games:** Promote locked games (`hero-tower-math`, `crowd-clash`, `pull-the-pin`, `bridge-sniper`) one at a time using the standardized Hub Template (Shared Audio + Shared VFX + Graphics Tiers + Asset Preload Gate + Strict Quality Gate).
3. **Retention Meta (Hub-Wide):** Rotating Daily Challenge modifiers and meaningful cross-game Hub profile progression.

---

## 5. Deploy Handoff Protocol

When a batch of **2–3 waves** is reviewed, verified (`npm run test:all && npm run typecheck && npm run build`), and merged onto `main`:
1. The Local Orchestrator confirms all batch PRs are merged cleanly on `main` and summarizes the changes for the Project Owner.
2. The Project Owner sends **`deploy`** to Antigravity, which pulls `main`, runs final sanity verification, and deploys `last-stand-action` to Google Cloud Run (`macro-ruler-3lhpf`, `europe-west2`).
3. The Project Owner tests the live URL on mobile (`https://adgames-hub.cloud.run` / `https://last-stand-shooter.cloud.run`) and reports feedback before the next batch begins.
