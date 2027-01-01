# AdGames — 3D Web & Mobile Gaming Platform

> **"Play six distinct 3D arcade, strategy, and puzzle games — zero ads, bilingual AR/EN, one unified account."**

Built with **Three.js + React + Vite + TypeScript + Firebase Auth + Firestore** and served via **Express (Node 22)** on **Google Cloud Run**.

---

## Live Games on the Platform (`src/platform/registry.ts`)

The catalogue holds six titles; the registry is the source of truth for which ones a player can
open today. `playable: false` means the card is visible as Coming Soon and cannot be launched,
for admins too.

| Title | Folder | State |
| --- | --- | --- |
| **Last Stand: Zero Hour** | `src/games/last-stand/`, `src/game/` | **Live flagship** — tactical 3D zombie squad shooter, chapter 1 is 15 African stages, plus Endless |
| **Crownfall: King's Stand** | `src/games/crownfall/` | **Beta** — hybrid 3D tower defense + action RPG, code-frozen until the quality gate passes |
| Hero Tower Math 3D | `src/games/hero-tower-math/` | Coming Soon (`playable: false`) |
| Crowd Clash 3D | `src/games/crowd-clash/` | Coming Soon (`playable: false`) |
| Pull The Pin 3D | `src/games/pull-the-pin/` | Coming Soon (`playable: false`) |
| Bridge Sniper & Jam 3D | `src/games/bridge-sniper/` | Coming Soon (`playable: false`) |

---

## Security & Anti-Cheat

- **Server-Side Anti-Cheat (`server/antiCheat.js`):**
  - Cryptographic **Firebase ID token verification** (RS256 against Google x509 certs, zero extra npm deps).
  - **One-time run session nonces** (`POST /api/anticheat/session` -> `POST /api/anticheat/verify-run`) blocking replay attacks.
  - Per-IP and per-UID rate limiting, minimum run durations, per-game plausibility envelopes, and HMAC-signed verification receipts.
  - `GET /api/anticheat/status` reports health, active runs, and anomaly flag count.
- **Anti-cheat secret (`ANTICHEAT_SECRET`):** the run-session token and the verification receipt are both HMAC-signed with this value. If it is unset the server generates a random one at boot, which means a restart or a second Cloud Run instance cannot verify the other's runs — set it explicitly in the service environment so runs survive a restart. Rotating it invalidates in-flight runs, which is the intended effect.
- **Publishing the rules:** `firestore.rules` is enforced only after `firebase deploy --only firestore:rules` (the CLI reads `firebase.json`, which targets `last-stand-db`). A rules change merged to `main` is not live until that runs.
- **Admin identity (`server.js`, `GET /api/admin/me`):** admin-only endpoints recognise the owner by **UID** (`ADMIN_UID`), never by an email address, and the address is no longer in the client bundle. With `ADMIN_UID` unset every caller is refused, which is the intended failure. The client asks `/api/admin/me` and fails closed.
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

## Deploy to Cloudflare

The address is `play.adgames-hub.workers.dev`: the Worker is `play` and the account's workers.dev name is `adgames-hub`. The built game is served as static files and `/api` runs `server/api.js` inside one Durable Object (`worker.js`, `wrangler.jsonc`). It fits the free plan. Once per computer: `npx wrangler@4 login`.

```bash
npm ci && npm run deploy
```

- The run-signing secret is made on the first start and stays in the Durable Object, so there is nothing to set.
- `ADMIN_UID` (who may open the admin page) is a variable on the Worker in the Cloudflare dashboard. Without it nobody is an admin.
- The address has to be in Firebase → Authentication → Settings → Authorized domains, or Google sign-in is refused.
- Releases: Cloudflare builds and publishes the `live` branch on every push to it. `main` is never published by itself; the owner decides when `live` moves to it, with GitHub → Actions → Publish to players → Run workflow.
- Undo a bad release: `npx wrangler@4 rollback`.

## Publish

Players use https://play.adgames-hub.workers.dev. Publishing is GitHub, Actions, **Publish to players**, Run workflow, and only on the owner's word.

The old Cloud Run addresses are closed on purpose: their build could overwrite a signed-in player's progress. Do not deploy the game there or make that service public again. `ops/old-address` holds a notice page for them that is not deployed yet.
