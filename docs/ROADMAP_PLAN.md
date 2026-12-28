# AdGames Hub & Flagship Games — Master Execution Roadmap (v2.2)

This document is the **Single Source of Truth** for the multi-agent development workflow across **Antigravity**, **Instinct**, the **Local Orchestrator Agent**, and the **Project Owner (Creative Director & Playtester)**.

> **Active Roster Update:** Manus has been removed from the workflow. All engineering, architecture, shared Hub infrastructure, and flagship game development are executed exclusively by **Antigravity** and **Instinct** under strict zero-overlap file ownership.

---

## 1. Strategic Vision & Product Direction

Our goal is to elevate **AdGames** from an early multi-game prototype into a **real, polished, mobile-first 3D game hub** (`390x844` portrait primary, desktop-ready, full AR/EN bilingual parity) by focusing relentlessly on **one flagship at a time** while building reusable Hub infrastructure:

1. **Focused Hub Presentation (Calm Classic Dark Editorial — Done on `main`):**
   - **Last Stand: Zero Hour** is the primary flagship (large Hero Banner at top of Hub).
   - **Crownfall: King's Stand** remains playable below as a secondary card marked **`BETA / EARLY ACCESS`** and is **code-frozen** until Last Stand V1.0 clears the Strict Quality Gate.
   - The remaining 4 games (`hero-tower-math`, `crowd-clash`, `pull-the-pin`, `bridge-sniper`) stay preserved in `src/games/` (not deleted) but are locked as **`Coming Soon`** (`playable: false`) in a clean 2×2 grid for **everyone including Admins** until their roadmap phase arrives.
2. **Hub-First Reusable Core (`src/shared/`):**
   - Every foundational system (Real SFX Audio Engine, VFX & Juice Toolkit, Interactive 2D World Map Component, Gameplay & Performance Telemetry, Graphics Presets, Asset Preload Gate) is built once in `src/shared/` so `Crownfall` and every future Hub game inherit real-game polish immediately.
3. **Vertical Slice First → Then Scale (`Last Stand V1.0`):**
   - **Rule #1:** Never build 5 cities and 5 heroes before proving that **1 complete city (`Cairo Outskirts`) + 1 hero (`Marcus`) + real SFX + instant death/retry loop + tuned balance** genuinely feels like a real, fun game.
   - Only after the **Cairo Vertical Slice Gate** is playtested and signed off by the Project Owner do we scale to the remaining 4 Africa cities and 4 unlockable heroes.
4. **Last Stand V1.0 — World Liberation Campaign (Africa First):**
   - **Core Identity:** Crisp **Squad Lane Shooter** (left/right movement, 5-hero squad formation, hybrid tactical gates, manual reload & armor plating, punchy combat feel).
   - **World Liberation Map:** A full global 2D interactive map (SVG/Canvas) showing dozens of cities across continents — all initially **locked**. We unlock the world region-by-region, starting with **Region 1: Africa (5 handcrafted cities + Africa Liberation Boss)** + **Endless Mode** for V1.0, designed on a scalable data-driven region architecture so Europe, Middle East, Asia, and the Americas can be added seamlessly in future updates.
   - **5-Hero Progression & Loadouts:** Players start with **1 Hero (`Marcus`)** and unlock the remaining **4 Heroes** (`Elena`, `Tarek`, `Sara`, plus a **5th specialist hero**) in **any order** using earned Coins. Each hero has a signature weapon and **2 upgradeable attachment slots** (e.g., extended mag, piercing/cryo rounds, crit optic) purchased and upgraded with Coins.
   - **Day-2 Retention in V1.0:** Daily Streak rewards directly grant `Last Stand` Coins, paired with **2 lightweight Daily Missions** inside `Last Stand` (e.g., eliminate 150 zombies / clear a city without dying) so players have a concrete reason to return tomorrow.

---

## 2. Core Gameplay Contracts (`Last Stand V1.0`)

### A. Death & Retry Loop (Mandatory Spec)
The death → retry cycle is the most repeated loop in the game and must feel fast, fair, and motivating:
- **Zero-Cost Instant Retry (`< 1s`):** Clicking Retry resets the run immediately without reloading 3D models, audio buffers, or shaders. No energy bars, hearts, or wait timers blocking play.
- **Partial Coin Retention (`60%`):** On defeat, players keep **60% of the Coins** collected during the run so every failed attempt still moves them visibly closer to a weapon attachment or new hero.
- **Dual Defeat CTA:** The Defeat screen always shows two clear actions side-by-side:
  1. **Instant Retry / إعادة فورية** (primary action)
  2. **Upgrade Squad / تطوير الفرقة** (jumps straight to Hero Loadout / Attachments so the player knows how to come back stronger)

### B. Target Difficulty Curve per City (Africa V1.0)
Difficulty is measured by **target attempts for an average player** progressing naturally with earned Coins — not vague "harder enemies" or impossible stat walls. The attempt counts below were measured before the enemy ladder landed, so they are targets to re-measure, not current readings:

| City | Checkpoint | Visual Atmosphere | Target Attempts | Core Gameplay Focus |
|---|---|---|---|---|
| **City 1** | **Cairo Outskirts** *(Vertical Slice)* | Daylight dust haze | **1–2 attempts** | Movement, reload rhythm, gate readability, core combat feel |
| **City 2** | **Alexandria Port** | Coastal overcast | **2–3 attempts** | Runners & interactive explosive barrels |
| **City 3** | **Khartoum Highway** | Sunset ambush | **3–4 attempts** | Shielders & Spitters (first real push for 2nd hero or attachments) |
| **City 4** | **Nairobi Overpass** | Dusk rain/storm | **4–6 attempts** | Chargers, multi-lane pressure, tactical gate risk-reward |
| **City 5** | **Johannesburg Citadel** *(Liberation Boss)* | Night searchlights | **5–8 attempts** | Bloaters debut here; full archetype counterplay + multi-phase telegraphed Africa Boss |

### C. Gameplay & Performance Telemetry Spec (`src/telemetry.ts`)
Balance is tuned from data, not guesswork. `src/telemetry.ts` records lightweight, anonymized events with zero per-frame allocation:
- **Gameplay Events:**
  - `city_start` (`cityId`, `attemptNumber`, `heroCount`, `loadoutPower`)
  - `city_death` (`cityId`, `progressPct`, `causeOfDeath`, `heroCount`, `durationSec`, `coinsRetained`)
  - `city_clear` (`cityId`, `attemptCount`, `durationSec`, `remainingHpPct`, `coinsEarned`)
- **Performance Events:**
  - Sampled frame rate (`p50`, `p10` FPS), graphics tier (`low`/`medium`/`high`), and asset-load duration (cache hit vs. cold download).

### D. Core Lane Combat Loop Contract (Mandatory Acceptance Gate)
Movement must directly decide survival — standing still must **not** clear stages:
- **Early Lane Commitment:** Regular zombies and special units stop laterally homing onto `playerX` well ahead of contact and commit to readable lanes instead of sliding across lanes into stationary players.
- **Dodgeable Contact & Telegraphs:** Keep contact/blast envelopes (including `bloater` blast and `charger`/`boss` Slam & Charge lanes) narrow and cleanly telegraphed so dodging sideways into an open lane reliably avoids damage.
- **Harness Acceptance Gate:** An automated deterministic test harness must verify that **a stationary player loses `Cairo Outskirts`**, while **an actively dodging/moving player clears `Cairo Outskirts`** within the 1–2 attempts target.

---

## 3. Work-Stream Ownership (Zero File Overlap)

To prevent merge conflicts during parallel execution, every wave enforces strict domain ownership:

| Stream | Owner | Owned Paths |
|---|---|---|
| **Stream A — Platform, Hub & Shared Core** | **Antigravity** | `src/platform/AdGamesHub.tsx`, `src/platform/registry.ts`, `src/platform/types.ts`, `src/shared/audio/*`, `src/shared/three/vfx.ts`, `src/shared/map/*`, `src/shared/ui/*`, `src/telemetry.ts`, `public/audio/**`, `docs/ROADMAP_PLAN.md` |
| **Stream B — Flagship Game (`Last Stand`, then `Crownfall`)** | **Instinct** | `src/game/*`, `src/games/last-stand/*`, `public/models/**`, `public/sw.js`, `public/asset-manifest.json`, `scripts/build-asset-manifest.mjs`, `scripts/test-*`, `server.js` |
| **Orchestration & PR Review** | **Local Agent** | Assigns waves, enforces the PR Contract, reviews diffs, requests fixes, and merges verified PRs onto `main` |
| **Final Gate & Deploy** | **Antigravity** | Runs final verification on `main`, records the previous known-good revision, and deploys `last-stand-action` to Google Cloud Run (`europe-west2`) |
| **Creative Direction & Playtest Gate** | **Project Owner** | Reviews visual/audio direction and runs real-device mobile playtests on batched milestones |

> **Shared files (`src/App.tsx`, `src/styles.css`, `src/firebase.ts`, `firestore.rules`, `package.json`)** must **NEVER** be modified concurrently by both streams. Only one explicitly designated PR per wave may touch a shared file.

---

## 4. Mandatory PR Contract & Delivery Rhythm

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
- We batch **2–3 completed waves** onto `main` before triggering a consolidated **Cloud Run Deploy** (`last-stand-action`, `europe-west2`) and a real-device mobile playtest by the Project Owner.
- Any P0/P1 regressions found during playtesting are fixed in a focused hotfix wave before starting the next milestone.

---

## 5. Execution Phases & Waves

### Phase 0 — Completed Foundation (Done on `main`)
- [x] Persistent local asset cache (`public/sw.js`, `src/platform/assetCache.ts`, `src/shared/ui/AssetPreloadGate.tsx`, immutable headers in `server.js`).
- [x] Graphics quality tiers (`src/platform/graphicsSettings.ts`) & shader pre-warming.
- [x] Last Stand camera framing, unbleached `zombie.glb`, bone-anchored archetype props, magazine/reload/armor plating, and removal of mid-run perk picker cards.
- [x] Crownfall compressed assets & map framing (now **frozen** in Beta until Last Stand V1.0 completes).
- [x] **Wave 1 — PR 1A (`feat/hub-rework-focus` & classic dark editorial restyle — `211609e`, `b03a1e0`):** Reworked `AdGamesHub.tsx`, `registry.ts`, `App.tsx`, and `styles.css` with Last Stand Flagship Hero, Crownfall `BETA` card, and locked 2×2 `Coming Soon` grid for all users including Admins.

---

### Phase 1 — Isolated Engine Refactor, Core Loop & Cairo Vertical Slice (Batches: 1B Baseline → Wave 2)
*Goal: Prove a clean modular engine baseline (`Deploy #0`), fix the lane-dodge combat loop, and validate ONE complete city (`Cairo Outskirts`) with ONE hero (`Marcus`), instant death/retry, and 1–2 attempt balance BEFORE scaling to 5 cities and 5 heroes.*

#### Wave 1B (Instinct — Isolated Refactor & Baseline Deploy)
- **[Instinct] PR 1B (`refactor/last-stand-engine-modularize`) — Modularize `GameEngine.ts`**
  - Pure non-behavioral architectural refactor of `src/game/GameEngine.ts` into clean, testable modules under `src/game/engine/`:
    - `CameraRig.ts` (camera framing, smooth follow, screen shake hook)
    - `SquadFormation.ts` (1–5 hero formation positioning & animation sync)
    - `CombatSystem.ts` (weapon fire, recoil, reload, projectiles, hit detection)
    - `EnemySystem.ts` (spawning, pooling, archetype behaviors, knockback/hit reactions)
    - `GateHazardSystem.ts` (tactical gates, barrels, crates, lane triggers)
    - `HudBridge.ts` (throttled state snapshots to React)
  - Must preserve 100% existing gameplay behavior and pass `npm run test:all && npm run typecheck && npm run build`.

> **Milestone Deploy #0 — Isolated `PR 1B` Baseline (Before Gameplay Changes):** Merge and deploy `PR 1B` **by itself** so any refactor regression is caught immediately on a proven baseline rather than mixed into the Cairo vertical slice deploy.

#### Wave 2 (Parallel — Zero Cross-Stream Blockers → Cairo Vertical Slice)
- **[Antigravity] PR 2A (`feat/shared-real-audio-engine`) — Shared Real SFX Audio Engine (`src/shared/audio/`)**
  - Build reusable `HubAudioEngine` in `src/shared/audio/` supporting real decoded `AudioBuffer` SFX playback, pooling, pitch/gain micro-variation, voice limiting, ambient loops, persisted SFX/Ambience volume controls, and graceful fallback.
  - Bundle a curated **CC0/MIT SFX pack** under `public/audio/last-stand/` (AR, SMG, Shotgun, Sniper shots, reload clicks, flesh/armor hits, zombie groans/deaths, explosions, gate chime, UI clicks, subtle urban wind ambience) strictly **`< 1.5 MB` total** with `public/audio/LICENSE.txt`.
- **[Antigravity] PR 2B (`feat/shared-vfx-and-telemetry`) — Shared VFX/Juice Toolkit + Gameplay & FPS Telemetry**
  - Expand `src/shared/three/vfx.ts` with pooled impact sparks, muzzle flash bursts, blood/acid/armor hit particles, ground decals, hit-stop timer helper, and damped camera-shake controller.
  - Extend `src/telemetry.ts` with both **Gameplay Telemetry** (`city_start`, `city_death`, `city_clear`) and **Performance Telemetry** (`p50`/`p10` FPS, asset-load time).
- **[Instinct] PR 2C (`feat/last-stand-core-loop-lanes`) — Core Lane Combat Loop & Cairo Acceptance Test (First Gameplay PR After Deploy #0)**
  - Enforce early lane commitment, narrower dodgeable contact/blast envelopes (fixing continuous `playerX` tracking and oversized `bloater` blast radius), and telegraphed Slam/Charge lane attacks per §2D.
  - Ship an automated harness test proving **stationary player loses Cairo** and **moving player clears Cairo**.
- **[Instinct] PR 2D (`feat/last-stand-cairo-vertical-slice`) — Cairo Outskirts Vertical Slice + Death/Retry Loop (Adapter-Decoupled)**
  - Build the **Death & Retry Loop** spec: `< 1s` instant free retry, `60%` coin retention on defeat, dual Defeat CTA (`Instant Retry` + `Upgrade Squad`).
  - Wire audio/VFX/telemetry via thin local adapters (`src/game/sound.ts` and fallback hooks) so **`PR 2D` ships independently even if Stream A (`PR 2A`/`2B`) is still in flight**; once `HubAudioEngine` and `vfx.ts` are on `main`, a small follow-up step wires them cleanly with zero rewrite.
  - Polish **City 1: Cairo Outskirts** with `Marcus` (Hero 1) to hit the **1–2 attempts** target with crisp daylight dust lighting, zero foot-sliding, punchy shooting/reload feel, and readable tactical gates.

> **Milestone Deploy #1 — Cairo Vertical Slice Gate (After Wave 2):** Antigravity deploys `main` to Cloud Run → Project Owner plays **Cairo Outskirts** on mobile and signs off that **1 city + 1 hero + real movement loop + Death/Retry** genuinely feels fun before we scale to 5 cities and 5 heroes.

---

### Phase 2 — World Liberation Map, 5-Hero Squad & Africa Scale-Out (Batch 2: Waves 3–4)
*Unlocks immediately after Cairo Vertical Slice Sign-Off.*

#### Wave 3 (Parallel — Zero Overlap)
- **[Antigravity] PR 3A (`feat/shared-world-map-component`) — Reusable Interactive 2D World Map (`src/shared/map/`)**
  - Build a crisp, mobile-first **2D SVG/Canvas Interactive World Map** component in `src/shared/map/WorldMap.tsx` (reusable across Hub games):
    - Displays the **full world** with multiple continents and dozens of city checkpoints — all initially **locked** (subtle dark locked nodes with continent labels & "Locked / Next Region" indicators).
    - Supports smooth pan/zoom or continent focus, glowing liberation route lines between checkpoints, pulsing red infected beacons, green liberated checkmarks, and a boss skull marker on regional capitals.
    - Full AR/EN localization and zero 3D GPU overhead.
- **[Instinct] PR 3B (`feat/last-stand-5-heroes-attachments-gates`) — 5-Hero Roster, Start-With-1 Economy, 2 Attachment Slots & Hybrid Gates**
  - Rebase and incorporate existing `origin/feat/last-stand-hero-slots` (`dfcb8a3`: pure `squadRoster.ts`, 6 unit tests, `src/firebase.ts`, and tightly scoped 3-edit `firestore.rules`) cleanly onto `main` at the start of Wave 3 rather than beforehand.
  - Add a **5th specialist hero** (e.g., Pyro/Cryo or Demolitions specialist) to `src/game/data.ts` alongside `Marcus`, `Elena`, `Tarek`, and `Sara`.
  - Replace temporary `+2 / x2 Squad` clone-spawning with a persistent **5-Hero Squad** formation:
    - Players start with **1 unlocked Hero (`Marcus`)** and unlock the other **4 Heroes in any order** using earned Coins.
    - Each hero keeps their signature weapon and has **2 upgradeable attachment slots** (e.g., Slot 1: Magazine / Barrel; Slot 2: Tactical Mod / Optic) purchased and upgraded with Coins.
    - Wire distinct active/passive hero tactical skills for all 5 heroes + **Hybrid Tactical Gates** (Squad Buffs, Skill Overdrive, temporary power weapons, shootable risk-reward gates).
  - Designated shared-file update to `src/firebase.ts` / `firestore.rules` if cloud save schema needs new fields, audited via `firebase-rules-auditor` before deploy.

#### Wave 4 (Parallel — Zero Overlap)
- **[Instinct] PR 4A (`feat/last-stand-africa-5-cities-retention`) — Africa Cities 2–5, Liberation Boss & V1.0 Daily Retention**
  - Wire `src/shared/map/WorldMap.tsx` into `LastStandGame.tsx` as the primary Campaign screen (keeping Endless Mode accessible).
  - Build **Cities 2–5** on the scalable `WorldRegionDef` / `CityCheckpointDef` schema tuned to the **Target Difficulty Curve** (§2B):
    - **City 2: Alexandria Port** (2–3 attempts)
    - **City 3: Khartoum Highway** (3–4 attempts)
    - **City 4: Nairobi Overpass** (4–6 attempts)
    - **City 5: Johannesburg Citadel + Africa Liberation Boss** (5–8 attempts)
  - Wire **V1.0 Day-2 Retention**: connect Daily Streak rewards to `Last Stand` Coins + add **2 lightweight Daily Missions** inside `Last Stand` (reset daily, grant bonus Coins).
  - Show Europe, Middle East, Asia, and Americas on the map as **locked upcoming regions** ready for post-V1 content drops.
- **[Instinct] PR 4B (`feat/last-stand-cohesive-zombies`) — Cohesive Multi-Zombie Models & Enemy Counters**
  - Curate and integrate **3–4 art-consistent zombie `.glb` models** (Walker, Sprinter, Heavy Brute, Regional Boss) matching `zombie.glb` & hero realism, compressed **WebP → Meshopt** and registered in `public/asset-manifest.json` + SW cache.
  - Distinct counterplay per archetype (Bloater chain explosions, Shielder flanking/pierce, Runner spread counter) + telegraphed multi-phase Boss attacks.

> **Milestone Deploy #2 (After Wave 4):** Antigravity deploys `main` to Cloud Run → Project Owner plays through the entire **Africa 5-city World Map campaign**, tests 1 → 5 hero unlocking, weapon attachments, daily missions, real SFX, and combat feel on mobile.

---

### Phase 3 — Last Stand V1.0 Balance Pass & Strict Quality Gate (Batch 3: Wave 5)
*Goal: Tune difficulty using real gameplay telemetry from Playtest #2 and clear all 5 gates before unfreezing Crownfall.*

#### Wave 5 (Data-Driven Polish & Verification)
- **[Instinct] PR 5A (`polish/last-stand-v1-balance-and-feel`) — Telemetry-Driven Balance & Polish**
  - Use `city_death` / `city_clear` telemetry to tune Coin economy, Hero/Attachment costs, and wave pressure so Cities 1–5 match the target attempt curve (§2B).
  - Polish animation blending, hitbox precision, mobile touch responsiveness, and UI spacing at `390x844`.
- **[Antigravity] PR 5B (`chore/v1-quality-gate-audit`) — Performance & Asset Audit**
  - Verify audio bundle size `< 1.5 MB`, `.glb` decode cleanliness, SW cache hit speed, and `p50`/`p10` FPS telemetry across Low/Medium/High presets.

### Strict V1.0 Quality Gate (Mandatory Before Moving to Crownfall)
`Last Stand V1.0` is **NOT** declared complete until **all 5 gates pass**:
1. **Named Reference Device Performance:** Sustained **`≥ 50 FPS`** (`p50 ≥ 50`, `p10 ≥ 40`) on the **Reference Device Baseline**: Project Owner's primary mobile phone + mid-tier Android baseline (`4 GB RAM`, `390x844` portrait, Medium graphics preset) across Cities 1–5 and Endless.
2. **Audio Budget:** Total compressed SFX/ambience pack strictly **`< 1.5 MB`** with zero clipping or missing cues.
3. **Zero Runtime Errors:** Zero Console errors, zero WebGL warnings, zero `MeshoptDecoder` / SW cache errors.
4. **Automated Suite Green:** `npm run test:all && npm run typecheck && npm run build` all pass on `main`.
5. **Owner Playtest Sign-Off:** Project Owner completes a real mobile playthrough of all **5 Africa cities + Boss** and approves gameplay feel, audio, death/retry loop, and progression.

---

### Phase 4 — Crownfall Overhaul (Post–Last Stand V1.0)
*Unlocks ONLY after Last Stand V1.0 clears the Strict Quality Gate.*
- Remove the `BETA` badge on Crownfall once its overhaul ships.
- Reuse every shared Hub system built by Antigravity: `HubAudioEngine` (medieval CC0/MIT SFX pack `< 1.5 MB`), `src/shared/three/vfx.ts`, `src/shared/map/WorldMap.tsx` (Kingdom Campaign Map), `graphicsSettings.ts`, and `telemetry.ts`.
- Follow the same Vertical Slice → Scale discipline: Stage 1 Vertical Slice → Active King synergies & distinct bosses → 15-stage telemetry-tuned balance → Strict Quality Gate.

---

### Phase 5 — World Expansion & Future Hub Games
*Once both flagships (`Last Stand` & `Crownfall`) are live at V1.0 quality:*
1. **Last Stand World Expansion:** Unlock new continents on `WorldMap` (Europe, Middle East, East Asia, Americas) using the data-driven `WorldRegionDef` pipeline — adding dozens of new cities without engine rewrites.
2. **Unlocking `Coming Soon` Hub Games:** Promote locked games (`hero-tower-math`, `crowd-clash`, `pull-the-pin`, `bridge-sniper`) one at a time using the standardized Hub Template (Shared Audio + Shared VFX + Graphics Tiers + Asset Preload Gate + Strict Quality Gate).
3. **Hub-Wide Retention Meta:** Rotating cross-game Daily Challenge modifiers and unified Hub profile rewards.

---

## 6. Deploy Handoff & Instant Rollback Protocol

### Deploy Handoff
When a batch of **2–3 waves** is reviewed, verified (`npm run test:all && npm run typecheck && npm run build`), and merged onto `main`:
1. The Local Orchestrator confirms all batch PRs are merged cleanly on `main` and summarizes the changes for the Project Owner.
2. Before deploying, Antigravity records the **Last Known Good Revision** from Cloud Run (`gcloud run services describe last-stand-action --region=europe-west2 --format="value(status.latestReadyRevisionName)"`).
3. The Project Owner sends **`deploy`** to Antigravity, which pulls `main`, runs final sanity verification, deploys `last-stand-action` to Google Cloud Run (`macro-ruler-3lhpf`, `europe-west2`), and confirms `Ready: True`.
4. The Project Owner tests the live URL on mobile (`https://adgames-hub.cloud.run` / `https://last-stand-shooter.cloud.run`) and reports feedback before the next batch begins.

### Instant Cloud Run Rollback (< 10 Seconds)
If a newly deployed revision introduces a broken build, crash, or P0 regression in production, **do not wait for a hotfix build**. Immediately shift 100% of traffic back to the **Last Known Good Revision**:

```bash
gcloud run services update-traffic last-stand-action \
  --project=macro-ruler-3lhpf \
  --billing-project=macro-ruler-3lhpf \
  --region=europe-west2 \
  --to-revisions=<LAST_KNOWN_GOOD_REVISION>=100 \
  --quiet
```

Once traffic is restored to the known-good revision, investigate and fix the regression on `main` before re-deploying.
