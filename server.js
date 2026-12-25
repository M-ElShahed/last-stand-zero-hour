import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

// Lightweight in-memory live presence (95s TTL) & guest crash ring buffer (zero PII)
const SESSION_TTL_MS = 95_000;
const MAX_SESSIONS = 500;
const MAX_GUEST_CRASHES = 50;

/** @type {Map<string, { platform: string; mode: string; stage: number; signedIn: boolean; lastSeen: number }>} */
const activeSessions = new Map();
/** @type {Array<{ id: string; message: string; stack: string; context: string; platform: string; stage: number; appVersion: string; createdAt: string }>} */
const guestCrashes = [];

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
  const mode = ['lobby', 'campaign', 'endless'].includes(body.mode) ? body.mode : 'lobby';
  const stage = Math.max(0, Math.min(15, Math.round(Number(body.stage) || 0)));
  activeSessions.set(sessionId, {
    platform,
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
    stage: Math.max(0, Math.min(15, Math.round(Number(body.stage) || 0))),
    appVersion: cleanStr(body.appVersion, 32) || 'web',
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

app.get('/api/telemetry/summary', (_req, res) => {
  pruneSessions();
  const platforms = { ios: 0, android: 0, desktop: 0 };
  let liveInCombat = 0;
  let liveSignedIn = 0;
  let liveGuests = 0;

  for (const s of activeSessions.values()) {
    platforms[s.platform] = (platforms[s.platform] || 0) + 1;
    if (s.mode !== 'lobby') liveInCombat++;
    if (s.signedIn) liveSignedIn++;
    else liveGuests++;
  }

  res.status(200).json({
    liveNow: activeSessions.size,
    liveInCombat,
    liveSignedIn,
    liveGuests,
    platforms,
    guestCrashes,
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
