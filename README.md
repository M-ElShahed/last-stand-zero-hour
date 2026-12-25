# AdGames — Real 3D Mobile Ad Games Platform

> **"Play the real mobile-ad games everyone wants — 3D, zero ads, one unified account."**

Built with **Three.js + React + Vite + Firebase Auth + Firestore** and hosted on **Google Cloud Run**:
https://last-stand-shooter.cloud.run

---

## Games on the Platform
1. **Crownfall: King's Stand** (`src/games/crownfall/`) — *Kingshot-ad 3D Action Tower Defense* (move the 3D King, collect gold coins, stand on glowing floor pads to build Archer Towers, Knight Barracks, Stone Walls, and Gold Mills; 15 stages, 4 royal heroes, 4 bows, Lv 1–20 upgrades, Royal Pass, Missions, Leaderboard).
2. **Last Stand: Zero Hour** (`src/games/last-stand/`) — *3D Zombie Squad Highway Shooter* (multiplier gates, 15 stages, 4 heroes, 4 weapons, Roguelike Perks, Endless mode, Leaderboard).
3. **Roadmap in Hub** (`src/platform/registry.ts`): Hero Tower Math 3D, Crowd Clash 3D, Pull The Pin 3D, Bridge Sniper & Jam 3D.

---

## Run Locally

```bash
npm install          # or: bun install
npm run dev          # Vite dev server at http://localhost:5173
```

Production build + local server:

```bash
npm run build        # outputs dist/ (code-split per game!)
node server.js       # serves dist/ + live telemetry API at http://localhost:8080
```

---

## Project Architecture (Easy to Extend)

| Area | Path |
|---|---|
| Platform Shell, Unified Profile & Router | `src/App.tsx`, `src/platform/AdGamesHub.tsx` |
| Game Catalog Registry | `src/platform/registry.ts` |
| Game #1: Last Stand: Zero Hour | `src/games/last-stand/LastStandGame.tsx`, `src/game/` |
| Game #2: Crownfall: King's Stand | `src/games/crownfall/` (`CrownfallGame.tsx`, `CrownfallEngine.ts`, `data.ts`) |
| Shared Modals (Auth, Daily, Leaderboard, Perks, Bug Report, Admin) | `src/components/` |
| Firebase Auth, Cloud Saves & Bug/Crash Tracking | `src/firebase.ts`, `src/telemetry.ts`, `firestore.rules` |
| Express Server & Live Presence API | `server.js` |

### How to Add a New Game
1. Create a folder `src/games/<your-game>/` with `<YourGame>.tsx`, `<YourGame>Engine.ts`, and `data.ts`.
2. Flip `playable: true` in `src/platform/registry.ts`.
3. Add a lazy import in `src/App.tsx`.

---

## Deploy to Cloud Run

```bash
npm install && npm run build
rm -rf node_modules && npm install --omit=dev

gcloud alpha run deploy last-stand-action \
  --project=macro-ruler-3lhpf --billing-project=macro-ruler-3lhpf \
  --source . --no-build --base-image=nodejs22 --run-upload \
  --region=europe-west2 --allow-unauthenticated --max=1 --no-cpu-boost \
  --labels=managed-by=antigravity --quiet
```
