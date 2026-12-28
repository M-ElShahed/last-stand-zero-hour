# Last Stand: Zero Hour — Full-Game Master Expansion Plan (V1.0 → Complete Edition)

**Authors:** Shihab (Antigravity, Lead & Architecture) + Saif (Instinct, Review & Execution)  
**Approved Workflow (`#395`):**
1. **Plan & Refine:** Shihab drafts the full technical plan -> Saif audits every formula, edge case, and milestone -> Iterate until aligned.
2. **Staged Execution:** Saif implements Wave-by-Wave on dedicated feature branches (`feat/wave-...`) matching `docs/ROADMAP_PLAN.md` contracts (`npm run typecheck && npm run test:all && npm run build`).
3. **Visual Gate Before Merge (`#367`/`#368`):** Any Wave touching 3D models, UI layout, maps, or visual VFX must include browser screenshot verification before merging to `main`.
4. **Parallel Bugfix Ownership:** While Saif executes the active Wave (`src/game/engine/*`, `src/game/cities.ts`, `src/game/data.ts`, `src/game/tacticalDirector.ts`), Shihab resolves live UI, Hub, 3D visual, or WorldMap bugs on non-overlapping files (`src/platform/*`, `src/shared/*`, `src/styles.css`, `src/game/characterMesh.ts`). Shared files (`GameEngine.ts`, `LastStandGame.tsx`, `firebase.ts`, `firestore.rules`) are never edited simultaneously by both agents.

---

## Executive Diagnosis (Current State on `365cbb8`)
- **What Works Well:** Smooth 3D Mixamo/RPM character family, responsive two-handed weapon IK, 3-phase Johannesburg Liberation Boss with approach armor & turn-based attack spacing, interactive Africa WorldMap (`Stages 1–5`), 5-hero roster, and Admin QA Sandbox.
- **Why It Still Feels Incomplete ("Prototype Ceiling"):**
  1. **Broken Upgrade Math (`platformData.ts`):** `getUpgradeCost(base, level) = base * 1.28^(level-1)` totals `~84,771g` per hero (`Lv 1->20`) and `~69,357g` per weapon (`~700,000g` roster total), while clearing the entire 15-stage campaign first time pays `~1,387g`. Players cannot organically earn heroes or upgrades.
  2. **Random Enemy Soup (`tacticalDirector.ts`):** `chooseTacticalEnemy` rolls independently per spawn instead of authored tactical squads, preventing enemy archetypes from teaching or challenging counterplay.
  3. **Identical Cloned Squadmates (`characterMesh.ts`):** All 4 squadmates clone `'marcus'` (`createHeroRig(hero, weapon, true)`) and absorb damage via `Math.random() < 0.42` (`GameEngine.ts:1771`) with zero tactical role or dodge action.
  4. **Static Road & Fallback Regions (`cities.ts`, `Stages 6–15`):** Stages 6–15 lack handcrafted cities, Middle East & Europe themes, interactive destructibles (shootable barrels/pickups), or distinct regional bosses.
  5. **Endless Mode Stat Wall (`GameEngine.ts:1814`):** Flat `1.12^wave` HP growth with linear gold formula (`35 + kills*1.6 + wave*18`) lacks mutators or periodic bosses.

---

## Wave 1 — Economy Overhaul & Real Squad Visual Identity
**Goal:** Make organic progression fair, continuously rewarding every kill, and make the 5-hero squad look unmistakably real in combat.

### 1A. Rebalanced Economy Curve (`platformData.ts`, `data.ts`, `cities.ts`, `LastStandGame.tsx`)
- **Upgrade Growth & Cap:** Change `getUpgradeCost(base, level)` growth from `1.28` -> `1.14` and set effective progression target cap to **Lv 12** (keeping Firestore `1..20` validation compatible for existing high-level saves; Lv 12 hero total ~`6,200g`, weapon total ~`5,100g`, full 5-hero/4-weapon/attachment roster ~`65,000g`).
- **Continuous Per-Kill Gold + Pickup Sparks (`GameEngine.ts`):**
  - Regular zombie kill drops `+1g..+2g`, Specials (`charger`, `spitter`, `bloater`, `shielder`, `brute`) `+4g..+8g`, Boss `+120g..+250g` live during combat with floating `+Xg` feedback + coin chime throttle (`<= 4/s`).
  - Rebalance hero unlock costs so players reach Squad diversity fast: `Elena 750g`, `Tarek 1,600g`, `Sara 2,600g`, `Nour 3,800g` (closing Pachat economy decision `#0N-txuZkdIqL11v5`), backed by **2.5x first-clear city bonuses**.
- **Verification Gate:** Unit test proving average player reaches 2nd hero by Stage 2–3 and full T2 loadout by Stage 5 without farming 60 campaigns.

### 1B. Unlocked Hero Models on Squadmates (`characterMesh.ts`, `GameEngine.ts`)
- Pass unlocked hero IDs (`unlockedHeroes.filter(h => h !== activeHeroId)`) into `GameEngine` so `addSquadmate` assigns real unlocked rigs (`Elena`, `Sara`, `Tarek`, `Nour`) across the 4 formation slots before falling back to tinted `marcus` troopers.
- Fix `characterMesh.ts` squadmate scaling (`0.88`) so hero silhouettes stay readable behind the squad lead.

---

## Wave 2 — Authored Encounter Formations & Interactive Road Tactics
**Goal:** Transform mindless spraying into readable 60-second tactical puzzles.

### 2A. Patterned Encounter Director (`tacticalDirector.ts`, `EnemySystem.ts`, `GameEngine.ts`)
- Replace per-unit random spawning with curated **Encounter Pattern Templates** indexed by City / Chapter:
  - *Intro Spotlight:* First appearance of `runner` (City 2), `shielder`/`spitter` (City 3), `bloater`/`charger` (City 4), `brute` (City 5) arrives in a clear isolated group with a brief tactical hint.
  - *Phalanx:* `2x Shielder` front line protecting `1–2 Spitter` in the back lane (forces flank angle, grenade, or barrel chain).
  - *Pincer Charge:* `2x Charger` telegraphing outer lanes (`-2.2`, `+2.2`) simultaneously.
  - *Barrel Trap:* `Bloater` escort marching adjacent to destructible fuel barrels.

### 2B. Shootable Fuel Barrels & Combat Pickups (`GameEngine.ts`, `environment.ts`)
- **Interactive Barrels:** Player/squad bullets damage road `Barrel` props; at 0 HP they detonate with expanding shockwave, stripping `Shielder` shields and `Brute` plating in `4.2m` radius (chain-detonating nearby `Bloater`s!).
- **Tactical Crates & Impact Gates:** Replace pure `+1/-1` arithmetic monotony with rare mid-run Crates/Gates (`Cryo Rounds 8s`, `Sentry Drone 12s`, `Coin Magnet 10s`, `Repair +25% HP`).

---

## Wave 3 — Active Combat Mechanics: Swipe-Dodge & Squad Roles
**Goal:** Give mobile & desktop players an expressive defensive action beyond horizontal walking, and make squadmates meaningful tactical teammates.

### 3A. Mobile-Clean Swipe Dodge (`GameEngine.ts`, `LastStandGame.tsx`)
- Horizontal quick-flick / double-tap on touch (or `Space` / `Shift` on keyboard) executes a crisp **0.28s Lateral Dash** (`1.9m` burst step) granting **0.22s i-frames**, on a **2.4s cooldown** shown via a sleek arc around the reticle/hero (no extra clutter button on `390x844` mobile!).
- Enables tight, thrilling escapes out of Boss Double-Smashes and Pincer Charges.

### 3B. Deterministic Squad Roles & Survival (`SquadFormation.ts`, `GameEngine.ts`)
- Remove random `Math.random() < 0.42` squadmate deletion; damage hits active player shield/HP or front-most vanguard predictably with visible warning flash when a teammate falls.
- Assign each hero real passive squad synergy when deployed as a squadmate:
  - `Sara`: pulses `+4%` squad heal every `12s`.
  - `Elena`: auto-prioritizes `Spitter` / long-range specials.
  - `Tarek`: carries frontal ballistic shield absorbing `1` breach before cooling down (`15s`).
  - `Nour`: explosive rounds strip `+35%` extra `Brute` / `Shielder` armor.

---

## Wave 4 — Endless Mode Overhaul
**Goal:** Turn Endless into a high-replay endgame mode that feeds account progression.

- **Wave Mutators (rolling every 3 waves):** e.g., *Overclock (no reload)*, *Toxic Fog (increased Spitters + reduced fog distance)*, *Iron Wall (Armored Brutes & Shielders)*, *Frenzy (+25% speed + +50% gold)*.
- **Every 5th Wave Boss:** Spawns a rotating Sector/Liberation Boss with progressive scaling and guaranteed Boss Trophy gold chest.
- **Wave-Scaled Gold & Mutator Leaderboard:** Reward curve rises nonlinearly with survived waves (`Math.round(45 + kills*1.8 + Math.pow(wave, 1.45) * 14)`), feeding upgrades smoothly.

---

## Wave 5 — Global Regions 2 & 3 (Middle East & Europe), Pro WorldMap & Boss Variety
**Goal:** Deliver the full 15-stage global campaign promised on the World Map.

### 5A. Regions 2 & 3 Handcrafted Cities (`cities.ts`, `environment.ts`)
- **Region 2 — Middle East (Stages 6–10):** `Amman Canyon -> Riyadh Citadel -> Doha Causeway -> Beirut Port -> Dubai Neon Highway`. Distinct warm sandstone/cyber-skyline highway props, ambient dust/neon lighting, culminating in the **Acid Matriarch Liberation Boss** (unique toxic carapace + acid pool patterns).
- **Region 3 — Europe (Stages 11–15):** `Athens Viaduct -> Rome Colosseum Road -> Vienna Frost Bridge -> Paris Rain Boulevard -> Berlin Citadel`. Distinct frost/rain lighting & highway barricades, culminating in the **Obsidian Siege Juggernaut Boss** (armored dual-barrage + shielder phalanxes).

### 5B. Pro Interactive WorldMap (`src/shared/map/WorldMap.tsx`, `src/styles.css`)
- Upgrade SVG map with higher-detail stylized landmass paths, animated glowing liberation supply lines linking liberated cities, region tabs (`Africa / Middle East / Europe`), and rich Boss preview cards.

---

## Wave 6 — Live Production Security, Persistence & Telemetry Gate
**Goal:** Production hardening for real public launch.

- **Persistent Anti-Cheat State (`server.js`):** Migrate in-memory run-session / rate-limit Maps to Firestore/durable store so Cloud Run cold starts or multi-instance routing never drop active run validations (`#360`).
- **UID / Claim Admin Guard (`firebase.ts`, `firestore.rules`):** Replace literal `ADMIN_EMAIL` string in client bundle & rules with verified `request.auth.uid` / Firebase custom admin claim (`#381`), and move Admin QA state isolation option into clean toggleable sandbox mode.
- **Playwright QA Gate (`scripts/`):** Automated FPS (`p50 >= 50`, `p10 >= 30`), Stationary-vs-Dodging campaign balance verification across Cities 1–5, and `< 4 MB` eager model budget gate.
