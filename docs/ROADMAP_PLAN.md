# Last Stand & Crownfall — Long-Term Execution Roadmap

This document is the single source of truth for the multi-agent development workflow across **Instinct**, **Manus**, the **Local Orchestrator Agent**, and **Antigravity (Cloud Run Deploy & Final Gatekeeper)**.

---

## 1. Strategic Direction

Both flagship games (**Last Stand** and **Crownfall**) are evolving from broad prototypes into **deep, crisp, mobile-first 3D games** built on three pillars:

1. **Asset Caching & Smart Graphics:** Download 3D models once and cache locally on-device (Service Worker + Cache Storage + immutable headers) so repeat visits load near-instantly, combined with Meshopt/WebP compression, GPU quality tiers, and shader pre-warming so higher visual quality never causes mobile stuttering.
2. **Last Stand Gameplay Depth:** Move beyond simple left/right swiping into tactical squad action with shootable/special gates, counter-based zombie behaviors, telegraphed boss mechanics, varied chapter environments, and punchy combat feel.
3. **Crownfall Gameplay Depth:** Deepen the hybrid Action RPG + Tower Defense loop using varied per-stage maps (2/3/4 lanes, shifted Keep), stage-dictated tower rosters, air vs. armored enemy counters, active King synergies, and distinct stage bosses.

---

## 2. Work-Stream Ownership (Zero File Overlap)

To prevent merge conflicts during parallel execution, every wave enforces strict domain ownership:

| Stream | Owner | Owned Paths |
|---|---|---|
| **Stream A** | **Instinct** | `server.js`, `public/sw.js`, `public/asset-manifest.json`, `scripts/build-asset-manifest.mjs`, `src/platform/assetCache.ts`, `src/platform/graphicsSettings.ts`, `src/game/*`, `src/games/last-stand/*`, `src/styles.css` |
| **Stream B** | **Manus** | `public/assets/**`, `src/games/crownfall/*`, `scripts/test-crownfall-*` |
| **Orchestration & Review** | **Local Agent** | Assigns waves in `pachat`, reviews PRs against the PR Contract, requests fixes, and merges verified PRs onto `main` |
| **Final Gate & Deploy** | **Antigravity** | Reviews final `main` state, runs full verification, and deploys to Google Cloud Run (`last-stand-action`, `europe-west2`) |

> **Shared files (`src/App.tsx`, `package.json`, `firestore.rules`)** must NOT be modified concurrently by both streams. If a wave requires a shared file change, only one explicitly designated PR may touch it.

---

## 3. Mandatory PR Contract

Every PR opened by **Instinct** or **Manus** MUST satisfy all of the following before merge:

1. **Base branch:** Always target `main` directly (never `Test`). Pull latest `main` before branching.
2. **Single responsibility:** One PR = one clear feature/fix. Never sneak unrelated gameplay/visual tweaks into a performance or infrastructure PR.
3. **File boundary compliance:** Only touch files within your assigned stream.
4. **Automated verification:** Must pass:
   - `npm run test:all`
   - `npm run typecheck`
   - `npm run build`
5. **Honest verification report:** Explicitly state in the PR description what was verified visually in a browser/mobile viewport vs. what was verified only by unit tests/build.
6. **Code-level sanity checks for reviewers:**
   - **3D gameplay physics:** Verify 3D coordinates (e.g., `x, y, z` for flying enemies and projectiles) match hitboxes and visual trajectories.
   - **Compression pipelines:** For `.glb` compression, always run WebP texture compression **first** and Meshopt geometry compression **second**, and verify `MeshoptDecoder` is wired in the loader with zero console decode errors.
   - **No silent regressions:** Check `git diff --stat` to ensure no stray files or unintended deletions.

---

## 4. Execution Phases & Waves

### Phase 1 — Asset Caching & Graphics Foundation (Wave 1 & Wave 2)
*Goal: Near-instant repeat loads + noticeably higher graphics without mobile frame drops.*

#### Wave 1 (Active)
- **[Instinct] PR 1A (`feat/asset-cache-sw`) — Persistent Local Asset Cache & Download Pack**
  - Generate `public/asset-manifest.json` (via `scripts/build-asset-manifest.mjs`) listing active Last Stand `.glb` models with content hashes and byte sizes.
  - Update `server.js` to serve hashed/versioned `.glb` & assets with `Cache-Control: public, max-age=31536000, immutable` while keeping `index.html` and `asset-manifest.json` `no-cache`.
  - Add `public/sw.js` + `src/platform/assetCache.ts` using Cache Storage API with versioned caches and auto-pruning of stale entries.
  - Add a clean bilingual (AR/EN) first-time "Downloading Game Assets (X.X / Y.Y MB)" progress overlay in `LastStandGame.tsx` (skipped completely on cache hit).
- **[Instinct] PR 1B (`feat/last-stand-graphics-tiers`) — Graphics Quality Tiers + Shader Pre-warm**
  - Add `src/platform/graphicsSettings.ts` with `low` / `medium` / `high` tiers (auto-detected from device specs + `localStorage` user override).
  - Wire tiers into `src/game/GameEngine.ts` (DPR caps `1.25 / 1.6 / 2.0`, shadows, lighting/fog polish, particle budgets) + `renderer.compile(scene, camera)` shader pre-warming before Wave 1.
  - Add a compact bilingual (AR/EN) `LOW / MED / HIGH` selector in Last Stand's lobby/settings UI.
- **[Manus] PR 1C (`perf/crownfall-asset-compression`) — Crownfall Asset Compression (17 MB → ~5 MB)**
  - Compress Crownfall `.glb` assets under `public/assets/` (WebP quality 80 first, then Meshopt second), preserving all animation clips and reporting before/after byte sizes.
  - Wire `MeshoptDecoder` into `src/games/crownfall/crownfallModels.ts`.
  - Verify zero decode warnings and no silent fallback to procedural rigs.
- **[Manus] PR 1D (`polish/crownfall-maps-visuals`) — Map Framing, Flyer Readability & Threat Telegraph**
  - Add dark ground contact-shadow discs beneath flying wyverns (`flyer`) at `y = 0.04` for instant spatial readability.
  - Verify and tune camera distance/angle across all 15 varied map layouts (`mapLayouts.ts`) so all build pads stay unclipped on mobile portrait (`390x844`).
  - Enhance the Crownfall HUD (`CrownfallGame.tsx`, `crownfall.css`) with clear Anti-Air / Anti-Armor tower role badges and pre-wave threat telegraphs (`🦇 AIR` / `🛡️ ARMOR`) in AR & EN.
  - Subtle kingdom lighting/ground-contrast polish without extra draw calls.

#### Wave 2 (Follow-up to Phase 1)
- **[Instinct] PR 2A (`feat/cache-crownfall-assets`):** Extend `asset-manifest.json` and Service Worker caching to cover the newly compressed Crownfall `public/assets/**` models.
- **[Manus] PR 2B (`feat/crownfall-graphics-tiers`):** Wire the shared `graphicsSettings.ts` quality tiers (`low`/`medium`/`high`) and shader pre-warming into `CrownfallEngine.ts`.

---

### Phase 2 — Last Stand Gameplay Depth (Stream A — Instinct)
*Goal: Transform Last Stand into a crisp, high-retention 5-Hero Squad Shooter with punchy tactical gates, cohesive zombie visuals, and meaningful coin progression.*

- **PR 2.5 / Immediate Visual Fix (`polish/last-stand-camera-zombies-shields`):**
  - Pull combat camera back to a balanced framing (`height: ~7.0`, `distanceBehind: ~8.2`, `fov: 46`) so road, gates, and incoming zombies read clearly on mobile portrait (`390x844`) without shrinking the squad.
  - Revert zombie body models to the cleaner original `zombie.glb` (removing the washed-out `paleZombieMap` bleaching pass) while preserving clean archetype readability.
  - Re-fit `riotShield`, `charger` horns, and `bloater` sac geometry/positions/scales to accurately match `zombie.glb`'s proportions.
- **Wave 3A (`feat/last-stand-hero-slots`) — 5-Hero Squad Slots & Coin Unlock Economy:**
  - Replace temporary `+2 / x2 Squad` clone-spawning with a persistent **5-Hero Squad** roster (5 formation slots; players start with 1–2 unlocked heroes and unlock/buy additional heroes up to 5 slots using earned Coins in the lobby).
  - Render the player's chosen 1–5 heroes in a clean 3D squad formation (fixed draw-call budget, crisp mobile performance).
  - Persist unlocked heroes & 5-slot loadout cleanly (designate a single scoped shared-file update to `src/firebase.ts` / `firestore.rules` if cloud persistence requires schema extension, with zero concurrent edits from Stream B).
- **Wave 3B (`feat/last-stand-hero-skills-gates`) — Distinct Hero Skills + Hybrid Tactical Gates:**
  - Give each hero a distinct active/passive tactical skill (e.g., Tank Shield, Sniper Pierce, Cryo Freeze, AoE Grenade/Flamethrower, Medic/Support Drone).
  - Convert road gates from `+Squad` into high-impact **Hybrid Tactical Gates**: Squad Buff gates (`+Fire Rate`, `+Crit`, `Pierce`, `Freeze Rounds`), **Skill Overdrive / Charge** gates, temporary power-weapon gates, and **shootable/convertible risk-reward gates**.
- **Wave 3C (`feat/last-stand-enemy-counters-models`) — Cohesive Multi-Zombie Models & Enemy Counters:**
  - Curate and integrate 3–4 art-consistent zombie `.glb` models matching the realistic/semi-realistic style of `zombie.glb` and our heroes (Walker, Sprinter, Heavy Brute, Boss), visually verified and compressed (WebP → Meshopt) with properly fitted shields/attachments.
  - Distinct counterplay per zombie archetype (Bloater chain explosions on death, Shielded flanking/pierce, Runner spread counter) + telegraphed boss attacks (`Slam` / `Charge`).
- **Wave 4A (`feat/last-stand-chapter-biomes`):** 5 distinct chapter environments (Highway, Metro Tunnel, Airport, Rainy Port, Military Base) with interactive obstacles (explosive barrels, road-splitting wrecks).
- **Wave 4B (`polish/last-stand-combat-juice`):** Subtle hit-stop on crits/boss kills, distinct weapon recoil & audio profiles, and red-line danger proximity indicator.

---

### Phase 3 — Crownfall Gameplay Depth (Wave 3 & Wave 4, Stream B — Manus)
*Goal: Make the King + fixed-roster towers + varied maps feel like a cohesive tactical action game.*

- **Wave 3C (`balance/crownfall-15-stage-pass`):** Run the balance harness across all 15 varied maps with flyers & armour, tune flyer share (currently 14% first pass), and ensure every stage is winnable with smart building and punishing with random play.
- **Wave 3D (`feat/crownfall-king-synergy`):** Active King mechanics — standing near a tower **Overcharges** its fire rate (+40%), plus active tactical abilities (anti-air piercing volley, anti-armor ground shockwave, royal guard call).
- **Wave 4C (`feat/crownfall-stage-bosses`):** Unique boss mechanics for Stages 5, 10, and 15 (Stage 5 breaches the barricade wall, Stage 10 summons flyers, Stage 15 temporarily disables a tower until the King strikes the boss).
- **Wave 4D (`polish/crownfall-readability-audio`):** Distinct audio/VFX cues for anti-air hits, armor deflection vs. armor crack, and lane flight-path indicators for incoming air waves.

---

### Phase 4 — Meta-Progression, Retention & Telemetry (Wave 5)
*Goal: Strong reasons to return daily and data-driven performance tuning.*

- **Daily Challenge Mode:** Rotating daily stage modifiers (e.g., Double Flyers, Fast Reload, Armored Siege) with gold rewards.
- **Meaningful Upgrade Tree:** Upgrades that unlock visual/mechanical perks rather than flat `+5%` stat bumps.
- **Client Performance Telemetry:** Lightweight anonymized FPS & asset-load-time reporting to catch real-device regressions early.

---

## 5. Deploy Handoff Protocol

When a wave is completely reviewed, verified (`npm run test:all && npm run typecheck && npm run build`), and merged onto `main`:
1. The Local Orchestrator confirms all wave PRs are merged cleanly on `main` and notifies the user with a brief wave summary.
2. The user sends **`deploy`** to Antigravity, which pulls `main`, runs a final sanity verification, and deploys `last-stand-action` to Cloud Run (`europe-west2`).
