import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAntiCheatEngine } from './server/antiCheat.js';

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
    gameId: cleanStr(body.gameId, 32),
    mode: cleanStr(body.mode, 24),
    stage: body.stage,
    stats: body.stats && typeof body.stats === 'object' ? body.stats : {},
    uid,
    ip: clientIp(req),
  });
  res.status(result.status).json(result);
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

app.get('/api/telemetry/summary', (_req, res) => {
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

  res.status(200).json({
    liveNow: activeSessions.size,
    liveInCombat,
    liveSignedIn,
    liveGuests,
    platforms,
    liveByGame,
    guestCrashes,
    guestBugs,
  });
});

app.use(
  express.static(distDir, {
    maxAge: '1d',
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html') || filePath.endsWith('manifest.json')) {
        res.setHeader('Cache-Control', 'no-cache');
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
