import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isOwnerAccount } from './src/platform/adminGate.js';
import { createAntiCheatEngine, createRateLimiter } from './server/antiCheat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '16kb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

const antiCheat = createAntiCheatEngine();

async function resolveOptionalUid(req) {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) {
    return { uid: null, authError: null };
  }
  const token = authHeader.slice(7).trim();
  if (!token) return { uid: null, authError: 'Missing bearer token' };
  try {
    const decoded = await antiCheat.verifyFirebaseIdToken(token);
    return { uid: decoded.uid, authError: null };
  } catch (err) {
    return { uid: null, authError: err instanceof Error ? err.message : 'Invalid token' };
  }
}

function clientIp(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

// Anti-cheat endpoints: run session nonce issuance + plausibility verification
app.post('/api/anticheat/session', async (req, res) => {
  const { uid, authError } = await resolveOptionalUid(req);
  if (authError) {
    res.status(401).json({ ok: false, error: 'Invalid auth token' });
    return;
  }
  const body = req.body || {};
  const result = antiCheat.startRunSession({
    gameId: cleanStr(body.gameId, 32),
    mode: cleanStr(body.mode, 24),
    stage: body.stage,
    uid,
    ip: clientIp(req),
  });
  res.status(result.status).json(result);
});

app.post('/api/anticheat/verify-run', async (req, res) => {
  const { uid, authError } = await resolveOptionalUid(req);
  if (authError) {
    res.status(401).json({ ok: false, accepted: false, error: 'Invalid auth token' });
    return;
  }
  const body = req.body || {};
  const result = antiCheat.verifyRunResult({
    runId: cleanStr(body.runId, 64),
    sessionToken: cleanStr(body.sessionToken, 2048),
    gameId: cleanStr(body.gameId, 32),
    mode: cleanStr(body.mode, 24),
    stage: body.stage,
    stats: body.stats && typeof body.stats === 'object' ? body.stats : {},
    uid,
    ip: clientIp(req),
  });
  res.status(result.status).json(result);
});

/**
 * Who am I, as far as this server is concerned. The client asks instead of shipping an
 * address, and the answer fails closed: no token, a bad token, or no configured owner UID
 * all come back as `{ isAdmin: false }`.
 */
app.get('/api/admin/me', async (req, res) => {
  try {
    const isAdmin = await isVerifiedAdmin(req);
    res.json({ isAdmin });
  } catch {
    res.json({ isAdmin: false });
  }
});

app.get('/api/anticheat/status', (_req, res) => {
  const stats = antiCheat.getStats();
  res.status(200).json({
    ok: true,
    activeRuns: stats.activeRuns,
    flaggedCount: stats.flaggedCount,
    strictMode: stats.strictMode,
  });
});

// Lightweight in-memory live presence (95s TTL) & guest crash ring buffer (zero PII)
const SESSION_TTL_MS = 95_000;
const MAX_SESSIONS = 500;
const MAX_GUEST_CRASHES = 50;
const MAX_GUEST_BUGS = 50;

/** @type {Map<string, { platform: string; gameId?: string; mode: string; stage: number; signedIn: boolean; lastSeen: number }>} */
const activeSessions = new Map();
/** @type {Array<{ id: string; message: string; stack: string; context: string; platform: string; stage: number; appVersion: string; breadcrumbs: string; createdAt: string }>} */
const guestCrashes = [];
/** @type {Array<{ id: string; gameId?: string; category: string; severity: string; description: string; status: string; platform: string; stage: number; heroId: string; weaponId: string; appVersion: string; breadcrumbs: string; viewport: string; createdAt: string }>} */
const guestBugs = [];

// ---------------------------------------------------------------------------
// Admin gate for the guest crash/bug detail
//
// The guest rings hold stack traces, breadcrumbs and viewport strings, so the
// full entries are only returned to the verified admin. Everyone else gets the
// aggregate counts. Fails closed: no token, no web API key, or a failed lookup
// all mean counts only.
// ---------------------------------------------------------------------------

const firebaseWebConfig = (() => {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8');
    const cfg = JSON.parse(raw);
    return { apiKey: String(cfg.apiKey || '') };
  } catch {
    return { apiKey: '' };
  }
})();

const FIREBASE_API_KEY = String(process.env.FIREBASE_WEB_API_KEY || firebaseWebConfig.apiKey || '').trim();
// The owner's UID, not an address. An address in source ships to the browser bundle and
// identifies the account an attacker would want; the UID only lets this server recognise a
// token it already had to validate. Empty means nobody is an admin, which is the safe failure.
const ADMIN_UID = String(process.env.ADMIN_UID || '').trim();
if (!ADMIN_UID) {
  console.warn('[admin] ADMIN_UID is not set: admin-only endpoints will refuse every caller.');
}
/**
 * How long a verified-admin verdict is trusted before Google is asked again.
 *
 * This is a window, and it is worth naming: a token that was an admin when it was checked stays an
 * admin for up to five minutes after the account is disabled or the token is revoked, and a refusal
 * stays a refusal for the same five minutes. It is bounded on purpose - a check per request costs a
 * round trip to Google on every telemetry poll - but it is not "always current", and nobody should
 * read the tests as claiming that.
 */
const ADMIN_CHECK_TTL_MS = 5 * 60_000;
const ADMIN_CHECK_MAX_ENTRIES = 64;

/** @type {Map<string, { isAdmin: boolean; expiresAt: number }>} */
const adminCheckCache = new Map();

function bearerToken(req) {
  const header = String(req.get('authorization') || '').trim();
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : '';
}

/**
 * True only for a signed-in Firebase account whose UID is the configured owner UID.
 * Google's own accounts:lookup validates the ID token, so no JWT parsing happens
 * here, and results are cached briefly to keep the lookup off the hot path.
 * @param {import('express').Request} req
 * @returns {Promise<boolean>}
 */
async function isVerifiedAdmin(req) {
  const token = bearerToken(req);
  if (!token || !FIREBASE_API_KEY) return false;

  const cacheKey = crypto.createHash('sha256').update(token).digest('hex');
  const now = Date.now();
  const cached = adminCheckCache.get(cacheKey);
  if (cached && cached.expiresAt > now) return cached.isAdmin;

  let isAdmin = false;
  try {
    const lookup = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      }
    );
    if (lookup.ok) {
      const data = await lookup.json();
      const account = Array.isArray(data?.users) ? data.users[0] : null;
      const uid = String(account?.localId || '').trim();
      isAdmin = isOwnerAccount(ADMIN_UID, account);
    }
  } catch {
    isAdmin = false;
  }

  if (adminCheckCache.size >= ADMIN_CHECK_MAX_ENTRIES) {
    const oldestKey = adminCheckCache.keys().next().value;
    if (oldestKey) adminCheckCache.delete(oldestKey);
  }
  adminCheckCache.set(cacheKey, { isAdmin, expiresAt: now + ADMIN_CHECK_TTL_MS });
  return isAdmin;
}

function pruneSessions(now = Date.now()) {
  for (const [id, entry] of activeSessions.entries()) {
    if (now - entry.lastSeen > SESSION_TTL_MS) {
      activeSessions.delete(id);
    }
  }
}

function cleanStr(val, maxLen) {
  return String(val ?? '').slice(0, maxLen);
}

const VALID_GAMES = ['platform', 'last-stand', 'crownfall', 'hero-tower-math', 'crowd-clash', 'pull-the-pin', 'bridge-sniper'];
const VALID_MODES = ['lobby', 'campaign', 'endless', 'run', 'puzzle', 'map'];

app.post('/api/telemetry/ping', (req, res) => {
  const body = req.body || {};
  const sessionId = cleanStr(body.sessionId, 64).trim();
  if (!sessionId) {
    res.status(400).json({ ok: false });
    return;
  }
  const now = Date.now();
  pruneSessions(now);
  if (!activeSessions.has(sessionId) && activeSessions.size >= MAX_SESSIONS) {
    const oldestKey = activeSessions.keys().next().value;
    if (oldestKey) activeSessions.delete(oldestKey);
  }
  const platform = ['ios', 'android', 'desktop'].includes(body.platform) ? body.platform : 'desktop';
  const gameId = VALID_GAMES.includes(body.gameId) ? body.gameId : 'platform';
  const mode = VALID_MODES.includes(body.mode) ? body.mode : 'lobby';
  const stage = Math.max(0, Math.min(999, Math.round(Number(body.stage) || 0)));
  activeSessions.set(sessionId, {
    platform,
    gameId,
    mode,
    stage,
    signedIn: Boolean(body.signedIn),
    lastSeen: now,
  });
  res.status(200).json({ ok: true });
});

app.post('/api/telemetry/crash', (req, res) => {
  const body = req.body || {};
  const message = cleanStr(body.message, 500).trim();
  if (!message) {
    res.status(400).json({ ok: false });
    return;
  }
  const entry = {
    id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    message,
    stack: cleanStr(body.stack, 2000),
    context: cleanStr(body.context, 120) || 'window.error',
    platform: ['ios', 'android', 'desktop'].includes(body.platform) ? body.platform : 'desktop',
    stage: Math.max(0, Math.min(999, Math.round(Number(body.stage) || 0))),
    appVersion: cleanStr(body.appVersion, 32) || 'web',
    breadcrumbs: cleanStr(body.breadcrumbs, 1200),
    createdAt: new Date().toISOString(),
  };

  console.error('[CLIENT_CRASH]', JSON.stringify({
    context: entry.context,
    platform: entry.platform,
    stage: entry.stage,
    message: entry.message,
  }));

  if (!body.signedIn) {
    guestCrashes.unshift(entry);
    if (guestCrashes.length > MAX_GUEST_CRASHES) {
      guestCrashes.length = MAX_GUEST_CRASHES;
    }
  }
  res.status(200).json({ ok: true });
});

app.post('/api/telemetry/bug', (req, res) => {
  const body = req.body || {};
  const description = cleanStr(body.description, 600).trim();
  if (description.length < 3) {
    res.status(400).json({ ok: false });
    return;
  }
  const entry = {
    id: `gb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    gameId: VALID_GAMES.includes(body.gameId) ? body.gameId : 'platform',
    category: ['gameplay', 'ui', 'graphics', 'audio', 'account', 'other'].includes(body.category)
      ? body.category
      : 'other',
    severity: ['low', 'medium', 'high'].includes(body.severity) ? body.severity : 'medium',
    description,
    status: 'open',
    platform: ['ios', 'android', 'desktop'].includes(body.platform) ? body.platform : 'desktop',
    stage: Math.max(0, Math.min(999, Math.round(Number(body.stage) || 0))),
    heroId: cleanStr(body.heroId, 32) || 'none',
    weaponId: cleanStr(body.weaponId, 32) || 'none',
    appVersion: cleanStr(body.appVersion, 32) || 'web',
    breadcrumbs: cleanStr(body.breadcrumbs, 1200),
    viewport: cleanStr(body.viewport, 32),
    createdAt: new Date().toISOString(),
  };

  console.warn('[PLAYER_BUG]', JSON.stringify({
    gameId: entry.gameId,
    category: entry.category,
    severity: entry.severity,
    stage: entry.stage,
    description: entry.description.slice(0, 140),
  }));

  if (!body.signedIn) {
    guestBugs.unshift(entry);
    if (guestBugs.length > MAX_GUEST_BUGS) {
      guestBugs.length = MAX_GUEST_BUGS;
    }
  }
  res.status(200).json({ ok: true });
});

import { createStore, recordGameplay, summarizeGameplay } from './server/gameplayTelemetry.js';

/** Per-city gameplay aggregates; see server/gameplayTelemetry.js for the bounds and the reasoning. */
const gameplayByCity = createStore();

/**
 * The beacon is public by design - a guest mid-run has no session to prove - so volume is what
 * protects the table. This is the same sliding-window limiter the anti-cheat uses, not a second
 * one: two limiters that disagree is how two enemy tables happened.
 *
 * Both keys are checked: the address, and the account when there is one, so neither rotating
 * accounts nor rotating addresses is free. A dropped beacon still answers 204 - the client has
 * nothing useful to do with a rejection - and every drop is counted, so an attack shows up as a
 * number instead of vanishing.
 */
const gameplayLimiter = createRateLimiter({ windowMs: 60_000, max: 120 });
let gameplayDropped = 0;

app.post('/api/telemetry/gameplay', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const ip = clientIp(req);
  const { uid } = await resolveOptionalUid(req);
  const withinBudget =
    gameplayLimiter.allow(`ip:${ip}`) && (!uid || gameplayLimiter.allow(`uid:${uid}`));
  if (!withinBudget) {
    gameplayDropped += 1;
    res.status(204).end();
    return;
  }
  const ok = recordGameplay(gameplayByCity, req.body || {});
  res.status(ok ? 204 : 400).end();
});

app.get('/api/telemetry/summary', async (req, res) => {
  pruneSessions();
  const platforms = { ios: 0, android: 0, desktop: 0 };
  /** @type {Record<string, number>} */
  const liveByGame = {};
  let liveInCombat = 0;
  let liveSignedIn = 0;
  let liveGuests = 0;

  for (const s of activeSessions.values()) {
    platforms[s.platform] = (platforms[s.platform] || 0) + 1;
    const g = s.gameId || 'platform';
    liveByGame[g] = (liveByGame[g] || 0) + 1;
    if (s.mode !== 'lobby' && s.mode !== 'map') liveInCombat++;
    if (s.signedIn) liveSignedIn++;
    else liveGuests++;
  }

  const includeGuestDetails = await isVerifiedAdmin(req);

  /** @type {Record<string, unknown>} */
  const summary = {
    liveNow: activeSessions.size,
    liveInCombat,
    liveSignedIn,
    liveGuests,
    platforms,
    liveByGame,
    guestCrashCount: guestCrashes.length,
    guestBugCount: guestBugs.length,
  };

  if (includeGuestDetails) {
    summary.guestCrashes = guestCrashes;
    summary.guestBugs = guestBugs;
    summary.gameplay = summarizeGameplay(gameplayByCity);
    summary.gameplayDropped = gameplayDropped;
  }

  res.set('Cache-Control', 'no-store');
  res.status(200).json(summary);
});

const IMMUTABLE = 'public, max-age=31536000, immutable';
const NEVER_CACHE = 'no-cache, must-revalidate';

app.use(
  express.static(distDir, {
    maxAge: '1d',
    setHeaders(res, filePath) {
      // express.static calls this with (res, path, stat) - the request comes off res.req.
      const url = String(res.req?.url || '');
      const name = path.basename(filePath);

      // Anything whose name or URL carries a content hash can never go stale, so it can be cached
      // for a year. Vite already hashes /assets/*; models get a ?v=<hash> from the asset manifest.
      const hashedAsset =
        filePath.includes(`${path.sep}assets${path.sep}`) && /-[A-Za-z0-9_-]{8}\./.test(name);
      const versionedModel = filePath.includes(`${path.sep}models${path.sep}`) && /[?&]v=[0-9a-f]{8,}/.test(url);
      if (hashedAsset || versionedModel) {
        res.setHeader('Cache-Control', IMMUTABLE);
        return;
      }

      // Everything else must revalidate: the shell, the manifest, the service worker, and models
      // requested without a version. A year-long cache on an unversioned URL would pin an old build
      // on the device, which is a worse bug than a slow load.
      if (
        name === 'index.html' ||
        name === 'manifest.json' ||
        name === 'asset-manifest.json' ||
        name === 'sw.js' ||
        filePath.includes(`${path.sep}models${path.sep}`)
      ) {
        res.setHeader('Cache-Control', NEVER_CACHE);
      }
    },
  })
);

app.get('/healthz', (_req, res) => {
  res.status(200).json({ ok: true });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
