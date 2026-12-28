# Last Stand: Zero Hour — Full-Game Master Expansion Plan (v2.3 — Verified Roles & Execution Lock)

**Authors:** Shihab (Antigravity, Lead & Architecture) + Saif (Instinct, Audit, Math & PR Execution)  
**Status:** Verified GitHub branch/PR access (`#407`, `#408`). Ready for Wave 1 kickoff once Mahmoud picks the 2 tuning choices (`Lv 12 + refund vs Lv 20 @ 1.085x`, `Double-Tap vs Button Dodge`).

**Verified Execution Workflow (`#395` + `#407`/`#408`):**
1. **Plan & Refine:** Locked together (`v2.3`).
2. **True Role Ownership (`#407`/`#408`):**
   - **Saif (Instinct):** Implements code/specs on `feat/wave-<N>` branches (`src/game/balanceConfig.ts`, `src/game/economy.ts`, `src/game/engine/*`, `src/game/tacticalDirector.ts`, `src/game/cities.ts`, `src/game/data.ts`, `scripts/progression-sim.mjs`, `scripts/test-*`) and opens PRs against `main`.
   - **Shihab (Antigravity, Lead):** Reviews every PR diff, runs `typecheck + test:all + build` + `390x844` visual/FPS browser checks, posts browser screenshots before merge (`#367`/`#368`), merges onto `main`, and implements 3D/UI/WorldMap/Hub work + live playtest hotfixes cleanly in parallel.
3. **Branch & Preview Discipline:** Zero direct visual merges to `main` without browser screenshot verification. Shared files (`GameEngine.ts`, `LastStandGame.tsx`, `firebase.ts`, `firestore.rules`) stay single-owner per step.

---

## Executive Diagnosis (Baseline `365cbb8`)
1. **Broken Upgrade Math (`platformData.ts`):** `base * 1.28^(level-1)` requires `~84,771g` per hero (`Lv 1->20`), `~69,357g` per weapon (`~700,000g` total roster), vs `~1,387g` total campaign payout.
2. **Random Enemy Soup (`tacticalDirector.ts`):** Independent per-spawn rolls scatter specialized zombies (`Shielder`, `Spitter`, `Charger`, `Bloater`, `Brute`) instead of readable tactical formations.
3. **Cloned Squadmates & RNG Mitigation (`characterMesh.ts`, `GameEngine.ts:1771`):** All 4 squadmates clone `'marcus'` and eat random hits via `Math.random() < 0.42` with zero dodge/reposition verb.
4. **Hardcoded Balance + Exposed Admin Email (`firebase.ts`, `firestore.rules`):** `ADMIN_EMAIL` literal ships in public JS bundles; combat/economy knobs live across multiple files.
5. **Fallback Regions (`Stages 6–15`) & Linear Endless (`GameEngine.ts:1814`):** Missing handcrafted Middle East & Europe cities, destructible road objects, and Endless mutators/bosses.

---

## Wave 1 — Economy Engine, Progression Simulator, Real Squad Models & UID Admin Hardening
**Goal:** Establish a single data-driven balance config, measurable organic economy, unique squad visuals, and clean Admin security immediately.

### 1A. Central Balance Config + Corrected Economy Curve (`balanceConfig.ts`, `economy.ts`, `platformData.ts`, `data.ts`, `cities.ts`)
- Create **`src/game/balanceConfig.ts`** as single source of truth for upgrade growth, gold drops, squad guard cooldown, and wave scaling so Wave 5 (10 new cities) inherits the curve automatically.
- Extract pure **`computeRunGold(...)`** into **`src/game/economy.ts`** (Node-safe, zero Three.js/DOM imports) so `GameEngine.ts` and `scripts/progression-sim.mjs` execute the exact same math.
- **Upgrade Curve Option A (Recommended — Zero Migration Risk):** Keep **`Lv 1..20`** max cap cleanly matching `firestore.rules` with flattened **`1.085x`** growth (`Hero Lv 1->20 = 9,606g`, `Weapon Lv 1->20 = 7,861g`, full roster **`~99,000g`** ≈ `6h` gameplay).
- *Alternative Option B (Faster 3.5–4h Roster + Migration):* Cap effective level at `12` with `1.14x` growth (`5,071g` hero / `4,147g` weapon / `~61,100g` total) + one-time gold refund for legacy `Lv 13–20` profiles.
- **Rebalanced Hero Unlocks & First-Clear Bonus:** `Elena 750g`, `Tarek 1,600g`, `Sara 2,600g`, `Nour 3,800g` (backed by `2.5x` first-clear city bonus).
- **Coalesced Kill-Gold Popups (`GameEngine.ts`):** Regular kill `+1–2g`, Special `+4–8g`, Boss `+120–250g`. Batch floating coin gains into **one accumulated `+Xg 💰` toast every `0.5s`** (never 32 overlapping popups per frame).
- **Simulation Gate:** Add **`scripts/progression-sim.mjs`** importing `src/game/economy.ts` to assert hours-to-2nd-hero and hours-to-full-roster deterministically.

### 1B. Unlocked Hero Rigs on Squadmates (`characterMesh.ts`, `GameEngine.ts`)
- Pass `unlockedHeroes.filter(h => h !== selectedHeroId)` into `GameEngine` so `addSquadmate` spawns actual unlocked Hero GLBs (`Elena`, `Sara`, `Tarek`, `Nour`) in formation before falling back to tinted `marcus` troopers.

### 1C. Immediate Admin UID Security Fix (`firebase.ts`, `firestore.rules`, `App.tsx`) — *Promoted from Wave 6*
- Remove literal `ADMIN_EMAIL` string from public client JS (`src/firebase.ts`); resolve admin privilege cleanly from verified `uid` / custom claim (`auth.currentUser.uid === ADMIN_UID` or server claim check via `/api/admin-check` / `firestore.rules` `request.auth.uid`), keeping Firestore security rules authoritative.

### Per-Wave Gate (`Wave 1`)
- Add **`scripts/pw-fps.mjs`** + `playwright` devDependency inside the repo so the mobile FPS gate is self-contained and reproducible (no external scripts outside repo).
- Pass `npm run typecheck && npm run test:all && npm run build`, `node scripts/progression-sim.mjs`, and `node scripts/pw-fps.mjs` (`390x844`, `p50 >= 50`, `p10 >= 30`).

---

## Wave 2 — Authored Encounter Formations & Destructible Road Tactics
**Goal:** Make every wave a readable tactical puzzle with interactive highway props.

### 2A. Patterned Encounter Director (`tacticalDirector.ts`, `EnemySystem.ts`, `GameEngine.ts`)
- Replace per-spawn independent rolls with City-authored **Encounter Pattern Templates**:
  - *Spotlight Intro:* First appearance of `runner` (City 2), `shielder`/`spitter` (City 3), `charger` (City 4), `bloater` (City 5), `brute` (City 7) enters alone with a subtle 1-line counter hint. These are the stages the engine actually spawns each kind on (`firstSpawnStages()` in `tacticalDirector.ts`), and the field guide is tested against the same function.
  - *Phalanx:* `2x Shielder` front line screening `1–2 Spitter` rear casters.
  - *Pincer Charge:* `2x Charger` telegraphing outer lanes simultaneously.
  - *Barrel Ambush:* `Bloater` escort marching beside explosive barrels.

### 2B. Shootable Fuel Barrels & Combat Pickups (`GameEngine.ts`, `environment.ts`)
- Player & squad fire hits road `Barrel` props; at 0 HP they trigger a `4.2m` AoE blast stripping `Shielder` shields and `Brute` plating and chain-detonating nearby `Bloater`s.
- Add tactical road crates/gates (`Cryo Rounds 8s`, `Sentry Drone 12s`, `Coin Magnet 10s`, `Repair +25% HP`).
- **FPS Guard:** Strict pooled barrel fragments + capped explosion decals (`test-explosion-budget.mjs`), verified at `390x844`.

---

## Wave 3 — Dodge Mechanics & Deterministic Squad Synergy
**Goal:** Deepen player micro-skill without crowding mobile touch controls, and tune squad survivability via one transparent constant.

### 3A. Zero-Conflict Dodge Trigger (`GameEngine.ts`, `LastStandGame.tsx`) — *(Owner Control Choice #2)*
- Horizontal continuous drag already steers hero X; raw swipe-flick risks false positives. Verifiable input acceptance criteria:
  - **(Recommended)** **Double-Tap Bottom-Third Screen Edge** (`left` / `right` outer third in lower `1/3` viewport; both taps within `<= 250ms` and `< 20px` displacement so dragging never triggers dodge) + desktop `Space` / `Shift` -> **0.28s Lateral Dash** (`1.9m` step, **0.22s i-frames**, **2.4s cooldown** shown as radial arc around hero).
  - *Alternative:* Dedicated quick-tap Dodge icon bottom-right beside Fire/Ult.
- Include **one-time dismissible dodge hint** ("Double-tap bottom corner to Dodge!") on first Wave 3 run.

### 3B. Scaled Squad Vanguard Guard & Hero Roles (`SquadFormation.ts`, `balanceConfig.ts`, `GameEngine.ts`)
- Remove `Math.random() < 0.42` squadmate deletion; replace with **Scaled Squad Vanguard Guard** (`SQUAD_GUARD_BASE_SEC / Math.max(1, squadCount)` with `SQUAD_GUARD_BASE_SEC = 14` in `balanceConfig.ts` -> `14s` with 1 mate scaling smoothly down to `3.5s` with 4 mates in Stage 15!).
- Passive squadmate perks per deployed hero: `Sara` (+4% squad heal every 12s), `Elena` (targets `Spitter`/specials first), `Tarek` (cuts frontal breach damage), `Nour` (+35% armor/shield shred).

---

## Wave 4 — Endless Mode Overhaul
- **Rolling Mutators every 3 waves:** *Overclock (unlimited mag)*, *Toxic Fog*, *Iron Wall*, *Frenzy (+25% speed / +50% gold)*.
- **Boss every 5 waves** using Sector/Liberation mechanics + Bonus Trophy Gold Chest.
- **Wave-Scaled Gold Curve:** `Math.round(45 + kills * 1.8 + Math.pow(wave, 1.45) * 14)` + mutator badges on Leaderboard.

---

## Wave 5 — Middle East & Europe Regions (`Stages 6–15`), Pro `WorldMap` & Boss Variety
- **Regions 2 & 3 (`cities.ts`, `environment.ts`):** Handcrafted 10 new cities (`Amman -> Riyadh -> Doha -> Beirut -> Dubai` culminating in **Acid Matriarch Boss**; `Athens -> Rome -> Vienna -> Paris -> Berlin` culminating in **Armored Siege Juggernaut Boss**), automatically calibrated to `Wave 1`'s `balanceConfig.ts`.
- **Pro `WorldMap` (`src/shared/map/WorldMap.tsx`):** Multi-continent stylized landmass paths, region filter tabs (`Africa / Middle East / Europe`), animated liberation supply lines, and Boss preview cards.
- **FPS Guard:** Mandatory Playwright `390x844` frame-time check across the new biomes before merge.

---

## Wave 6 — Live Server Persistence & Public Launch QA Gate
- Persist anti-cheat session tokens & rate limits in Firestore/durable store inside `server.js` (fixing Cloud Run cold-start & multi-instance splits from `#360`).
- Full cross-region Playwright campaign & Endless regression run + `< 4 MB` eager asset verification.

---

## Wave 7 — Chain-Locked Hero Rescue Gates, Harder Gates & Auto-Skill Kits *(Mahmoud #474 + #479)*
**Goal:** Replace abstract `+SQUAD` math gates with **Chain-Locked Named Hero Rescue Gates** (unlocked-only, no field duplicates), scale up general gate difficulty, and give every Hero an **Auto-Triggered Passive Skill Kit** (zero extra mobile HUD buttons).
- **Harder Gate Scaling & Dual-Challenge Gates (`GameEngine.ts`, `tacticalDirector.ts`):**
  - Scale red/challenge gate hit thresholds (`lockHp` / negative value depth `-15` to `-35`) with campaign stage & weapon DPS so flipping negative gates green demands active focus-fire.
  - Increase Dual-Challenge rate from `45%` (Stages 2–5) up to `70%` in Middle East & Europe (`Stages 6–15`).
- **Chain-Locked Hero Rescue Gates (`GameEngine.ts`, `LastStandGame.tsx`):**
  - Instead of generic `+SQUAD +2` blue gates, road gates spawn a specific **unlocked Hero** not yet active in the current squad (**Rescue Capsule**, e.g. `🔒 +SARA`, `🔒 +TAREK`, `🔒 +ELENA`, `🔒 +NOUR`)—with paired choice lanes.
  - **Padlock & Chain Lock (`#479`):** Hero gates start **chained/padlocked** (`lockHp` scaled by stage/DPS, ~8–16 hits to shatter the chains and unlock the capsule). Walking through a still-locked Hero gate fails to recruit (warning feedback); snapping the lock recruits the Hero beside you and activates their passive skills.
  - When all `5` squad slots are full, the gate offers a **Hero Synergy Overcharge** (skill trigger boost / Guard reset) or squadmate swap rather than falling back to generic `+5% DMG`.
- **3-Skill Auto-Passive Kit per Hero (`squadRoles.ts`, Heroes Tab UI):**
  - Each hero displays a **Skill List (`Lv.1` / `Lv.4` / `Lv.8`)** inside the Heroes tab—upgrades unlock new automatic combat triggers without adding manual tap buttons:
    - **Marcus:** *(Lv.1)* `+10% Squad Fire Rate` · *(Lv.4)* `Armor-Piercing Suppression Burst every 10th shot` · *(Lv.8)* `Squad Guard cooldown -1.5s`.
    - **Sara:** *(Lv.1)* `+4% Squad Heal / 12s` *(live in Wave 3B)* · *(Lv.4)* `Emergency Auto-Med Drone (+8% HP) below 35% HP` · *(Lv.8)* `-35% Acid/Hazard tick damage`.
    - **Tarek:** *(Lv.1)* `-20% Breach Damage` *(live in Wave 3B)* · *(Lv.4)* `Shockwave knockback (2.2m) on Squad Guard intercept` · *(Lv.8)* `+15% Max HP while deployed`.
    - **Elena:** *(Lv.1)* `+30% DMG vs Specials` *(live in Wave 3B)* · *(Lv.4)* `Auto Sniper Bolt on farthest Spitter every 6s` · *(Lv.8)* `+12% Squad Crit Chance`.
    - **Nour:** *(Lv.1)* `+35% Armor/Shield Shred` *(live in Wave 3B)* · *(Lv.4)* `Auto Cluster Frag every 14 kills` · *(Lv.8)* `Chain Voltage arc every 8s`.
- **Two-Hero Field Combos *(Bonus Synergy)*:** Deploying specific pairs activates a named bonus (e.g. `Tarek + Sara`: *Iron Medics* +5% Guard Heal; `Elena + Nour`: *Hunter Protocol* +15% Boss DMG).

---

## Wave 8 — Zombie Bestiary (`Field Guide`) & Regional Infected Variety *(Mahmoud Idea #480)*
**Goal:** Give Zombies a dedicated **Bestiary / Infected Field Guide** mirroring the Heroes roster: every new stage & chapter introduces distinct infected shapes/skills that illuminate permanently once encountered in combat.
- **Discovery Lighting (`spotlight.ts`, `PlayerProfileDoc`):**
  - Track `discoveredZombies: string[]` (`walker`, `runner`, `spitter`, `charger`, `bloater`, `shielder`, `brute`, `ravager`, `acid_matriarch`, `armored_juggernaut`, plus regional variants).
  - Undiscovered entries appear as dark locked silhouettes with their unlock hint (`e.g. "Encounter in Stage 6 — Amman"`). Facing one in combat illuminates the card (`NEW INFECTED DISCOVERED!`) and grants a small Intel Gold bonus (`+25g`).
- **Guide Card Details (`LastStandGame.tsx` — Field Guide modal/tab):**
  - Distinct silhouette/renders, Armor & Speed rating bars, **Combat Skills** (e.g. Spitter Acid Pool, Charger Dash Knockdown, Shielder Frontal Deflect, Bloater Death Blast), and **Recommended Counter Hero/Weapon**.
- **Chapter Visual & Skill Variety (`zombieVariants.ts`, Stages 6–15):**
  - Middle East (`Sand/Hazmat` Acid Spitter variants, Desert Brute) and Europe (`Frosted/Plated` Siege Shielder & Frost Runner) variants with clear tactical telegraphs on top of the Mixamo base rig.
