# Last Stand: Zero Hour — Full-Game Master Expansion Plan (v2.0 — Post-Audit)

**Authors:** Shihab (Antigravity, Lead & Architecture) + Saif (Instinct, Audit, Math & Execution)  
**Revision Note (v2.0):** Incorporates all 6 technical/ergonomic/security corrections from `@saif` (`#397`) prior to Wave 1 kickoff.

**Approved Workflow (`#395`):**
1. **Plan & Refine:** Shihab drafts -> Saif audits & refines -> Both lock v2 -> Mahmoud approves open tuning/control choices -> Saif executes Wave-by-Wave.
2. **Branch & Preview Discipline (`#367`/`#368`):** Each Wave develops on `feat/wave-<N>`, passes `npm run typecheck && npm run test:all && npm run build`, passes the **Per-Wave Mobile (`390x844`) FPS Gate**, and submits browser screenshots for any UI/3D change before merging to `main`.
3. **Zero-Overlap Parallel Bugfixes:** During Wave execution, Saif owns `src/game/engine/*`, `src/game/tacticalDirector.ts`, `src/game/balanceConfig.ts`, `src/game/cities.ts`, `src/game/data.ts`, `scripts/progression-sim.mjs`, `scripts/test-*`; Shihab owns Hub/UI/Visual hotfixes (`src/platform/*`, `src/shared/*`, `src/styles.css`, `src/game/characterMesh.ts`). Shared files (`GameEngine.ts`, `LastStandGame.tsx`, `firebase.ts`, `firestore.rules`) are locked to one owner per step.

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

### 1A. Central Balance Config + Corrected Economy Curve (`balanceConfig.ts`, `platformData.ts`, `data.ts`, `cities.ts`)
- Create **`src/game/balanceConfig.ts`** as the single source of truth for upgrade growth, gold drops, squad guard cooldown, and wave scaling so Wave 5 (10 new cities) inherits the curve automatically.
- **Corrected Upgrade Math:** Growth `1.28 -> 1.14`, Effective Max Level **12**:
  - Hero `Lv 1->12`: **`5,071g`**
  - Weapon `Lv 1->12`: **`4,147g`**
  - Rebalanced Hero Unlocks: `Elena 750g`, `Tarek 1,600g`, `Sara 2,600g`, `Nour 3,800g` (with `2.5x` first-clear city rewards).
  - Full 5-hero + 4-weapon + attachments roster total: **`~61,100g`** (~3.5–4 hours mobile progression vs ~300 gold/min late-game replay pace).
- **Existing `Lv 13–20` Save Migration (Owner Decision #1):** On profile load, clamp levels `> 12` to `12` and convert excess spent-value delta into a **one-time gold refund** (`firestore.rules` keeps backward read compatibility or clamps via `adminReset`). *(Alternative if owner prefers: keep cap 20 at `1.085x` growth.)*
- **Coalesced Kill-Gold Popups (`GameEngine.ts`):** Regular kill `+1–2g`, Special `+4–8g`, Boss `+120–250g`. Batch floating coin gains into **one accumulated `+Xg 💰` toast every `0.5s`** (never 32 overlapping popups per frame).
- **Simulation Gate:** Add **`scripts/progression-sim.mjs`** simulating `N` runs with actual engine rewards and asserting hours-to-2nd-hero (`<= 0.4h` / Stage 2–3) and hours-to-full-roster (`3.0–4.5h`).

### 1B. Unlocked Hero Rigs on Squadmates (`characterMesh.ts`, `GameEngine.ts`)
- Pass `unlockedHeroes.filter(h => h !== selectedHeroId)` into `GameEngine` so `addSquadmate` spawns actual unlocked Hero GLBs (`Elena`, `Sara`, `Tarek`, `Nour`) in formation before falling back to tinted `marcus` troopers.

### 1C. Immediate Admin UID Security Fix (`firebase.ts`, `firestore.rules`, `App.tsx`) — *Promoted from Wave 6*
- Remove literal `ADMIN_EMAIL` string from public client JS (`src/firebase.ts`); resolve admin privilege cleanly from verified `uid` / custom claim (`auth.currentUser.uid === ADMIN_UID` or server claim check via `/api/admin-check` / `firestore.rules` `request.auth.uid`), keeping Firestore security rules authoritative.

### Per-Wave Gate (`Wave 1`)
- `npm run typecheck && npm run test:all && npm run build` + `node scripts/progression-sim.mjs` + Mobile `390x844` FPS check (`p50 >= 50`, `p10 >= 30`).

---

## Wave 2 — Authored Encounter Formations & Destructible Road Tactics
**Goal:** Make every wave a readable tactical puzzle with interactive highway props.

### 2A. Patterned Encounter Director (`tacticalDirector.ts`, `EnemySystem.ts`, `GameEngine.ts`)
- Replace per-spawn independent rolls with City-authored **Encounter Pattern Templates**:
  - *Spotlight Intro:* First appearance of `runner` (City 2), `shielder`/`spitter` (City 3), `bloater`/`charger` (City 4), `brute` (City 5) enters alone with a subtle 1-line counter hint.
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
- Horizontal continuous drag already steers hero X; raw swipe-flick would fire accidental dodges during normal strafing. Therefore choose ONE clean non-colliding trigger:
  - **(Recommended)** **Double-Tap Left/Right screen edge** on touch (+ `Space` / `Shift` on desktop) -> **0.28s Lateral Dash** (`1.9m` step, **0.22s i-frames**, **2.4s cooldown** shown as radial arc around hero).
  - *Alternative:* Right-thumb quick-tap Dodge button bottom-right beside Fire/Ult.
- Include **one-time dismissible dodge hint** ("Double-tap side to Dodge!") on first Wave 3 run.

### 3B. Deterministic Squad Vanguard Guard & Hero Roles (`SquadFormation.ts`, `balanceConfig.ts`, `GameEngine.ts`)
- Remove `Math.random() < 0.42` squadmate deletion; replace with **Single-Knob Vanguard Shield Cooldown** (`SQUAD_GUARD_COOLDOWN_SEC = 14` in `balanceConfig.ts`) so the squad intercepts the first breach in a wave cleanly with clear visual shield recharge rather than arbitrary RNG deaths.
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
