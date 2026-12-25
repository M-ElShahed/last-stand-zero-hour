# Last Stand: Zero Hour

A 3D mobile (portrait) zombie squad shooter built with **Three.js + React + Vite**, with **Firebase Auth** (Google sign-in) and **Firestore** for cloud saves. It's hosted on **Google Cloud Run**.

Live: https://last-stand-shooter.cloud.run

---

## 1. Run it on your computer

Prerequisites: [Node.js 22+](https://nodejs.org) (or [Bun](https://bun.sh)).

```bash
npm install          # or: bun install
npm run dev          # starts Vite dev server at http://localhost:5173 (hot reload)
```

Production build + local server (same as Cloud Run):

```bash
npm run build        # outputs dist/
node server.js       # serves dist/ + telemetry API at http://localhost:8080
```

> Google sign-in works on `localhost`. If you open the game through another domain, add that domain under
> Firebase Console → Authentication → Settings → Authorized domains.

---

## 2. Where to change things

| What you want to change | File |
|---|---|
| Heroes, weapons, stats, prices, stages, chapters, missions, Battle Pass | `src/game/data.ts` |
| Gameplay: zombies, waves, shooting, squad, camera, HUD events | `src/game/GameEngine.ts` |
| Hero 3D models, rifle pose / hand IK | `src/game/characterMesh.ts`, `src/game/modelLoader.ts` |
| Map, sky, lighting, road and props | `src/game/environment.ts` |
| Sounds | `src/game/sound.ts` |
| Lobby UI, tabs, menus, texts (English / Arabic) | `src/App.tsx` |
| Colors and look of the UI | `src/styles.css` |
| Admin analytics dashboard | `src/components/AdminDashboard.tsx` |
| Cloud save, crash reporting, admin queries | `src/firebase.ts` |
| Web server and live-player / crash API | `server.js` |
| Database security rules | `firestore.rules` |

### 3D models
Models live in `public/models/` (`.glb` format, Mixamo-rigged characters work best).
To replace a model, drop in a new `.glb` **with a new filename**: the server caches files for one day. Then update the path in `src/game/modelLoader.ts`.

---

## 3. Admin dashboard

Sign in with the admin Google account (`ADMIN_EMAIL` in `src/firebase.ts`, which must match `isAdmin()` in `firestore.rules`). A green **Activity** icon then appears in the top bar. It shows:
- live players online now (in memory, resets when the server restarts)
- registered players, new players in the last 24h, active players, and device split
- recent matches and win rate
- crash reports with stack traces

Crashes are also printed in the Cloud Run logs with the tag `[CLIENT_CRASH]`.

---

## 4. Deploy

Requires the [gcloud CLI](https://cloud.google.com/sdk/docs/install), signed in to the account that owns project `macro-ruler-3lhpf`.

```bash
npm install && npm run build
# keep the upload small: only production deps
rm -rf node_modules && npm install --omit=dev

gcloud alpha run deploy last-stand-action \
  --project=macro-ruler-3lhpf --billing-project=macro-ruler-3lhpf \
  --source . --no-build --base-image=nodejs22 --run-upload \
  --region=europe-west2 --allow-unauthenticated --max=1 --no-cpu-boost \
  --labels=managed-by=antigravity --quiet
```

Publish security rules after editing `firestore.rules`:

```bash
gcloud alpha firebase security-rules release "cloud.firestore/last-stand-db" \
  --source=firestore.rules --project=macro-ruler-3lhpf --quiet
```

> ⚠️ Rules control who can read and write player data. Test any change carefully before you publish it.
