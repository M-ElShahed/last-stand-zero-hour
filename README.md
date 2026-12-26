# AdGames — 3D Web & Mobile Gaming Platform

> **"Play six distinct 3D arcade, strategy, and puzzle games — zero ads, bilingual AR/EN, one unified account."**

Built with **Three.js + React + Vite + TypeScript + Firebase Auth + Firestore** and served via **Express (Node 22)** on **Google Cloud Run**.

---

## Live Games on the Platform (`src/platform/registry.ts`)

1. **Last Stand: Zero Hour** (`src/games/last-stand/`, `src/game/`) — Tactical 3D Zombie Squad Shooter (15 stages + Endless).
2. **Crownfall: King's Stand** (`src/games/crownfall/`) — Hybrid 3D Tower Defense + Action RPG (15 stages + Endless).
3. **Hero Tower Math 3D** (`src/games/hero-tower-math/`) — Math Strategy + Tower Climbing Duel (30 floors).
4. **Crowd Clash 3D** (`src/games/crowd-clash/`) — Gate Multiplier Army Rush & Castle Siege (10 stages).
5. **Pull The Pin 3D** (`src/games/pull-the-pin/`) — Physics Puzzle & Treasure Adventure (expanding to 30 levels).
6. **Bridge Sniper & Jam 3D** (`src/games/bridge-sniper/`) — Tactical Sniper & Bridge Traffic Puzzle (12 sectors).

---

## Security & Anti-Cheat

- **Server-Side Anti-Cheat (`server/antiCheat.js`):**
  - Cryptographic **Firebase ID token verification** (RS256 against Google x509 certs, zero extra npm deps).
  - **One-time run session nonces** (`POST /api/anticheat/session` -> `POST /api/anticheat/verify-run`) blocking replay attacks.
  - Per-IP and per-UID rate limiting, minimum run durations, per-game plausibility envelopes, and HMAC-signed verification receipts.
  - `GET /api/anticheat/status` reports health, active runs, and anomaly flag count.
- **Firestore Security Rules (`firestore.rules`):**
  - Strict owner isolation, schema allowlists, backward-compatible expansion for Pull The Pin (30 stages / 90 stars) and Hero Tower Math (optional `critChance` & `attackSpeed` upgrades), plus per-write delta bounds to block blatant single-write tampering.

> Note: Direct client writes to Firestore remain enabled for backward compatibility with live accounts; full zero-trust leaderboard writes require moving leaderboard writes exclusively behind a trusted backend (Cloud Functions / Admin SDK).

---

## Local Development & Verification

```bash
npm ci
npm run dev          # Vite dev server
npm run typecheck    # TypeScript check
npm run test:all     # Anti-cheat + Tactical + Crownfall + Hero Tower Math suites
npm run build        # Production build -> dist/
npm start            # Express server (static dist/ + telemetry + anti-cheat APIs)
```

---

## Deploy to Cloud Run

```bash
npm ci && npm run build
rm -rf node_modules && npm install --omit=dev

gcloud alpha run deploy last-stand-action \
  --project=macro-ruler-3lhpf --billing-project=macro-ruler-3lhpf \
  --source . --no-build --base-image=nodejs22 --run-upload \
  --region=europe-west2 --allow-unauthenticated --max=1 --no-cpu-boost \
  --labels=managed-by=antigravity --quiet
```
