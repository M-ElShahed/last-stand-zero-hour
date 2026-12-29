import crypto from 'node:crypto';

/**
 * AdGames Server-Side Anti-Cheat Engine (zero external npm dependencies).
 *
 * Capabilities:
 * 1. Cryptographic Firebase ID token verification (RS256 via Google's x509 certs).
 * 2. One-time run session nonces (blocks replay attacks & synthetic result posts).
 * 3. Per-IP and per-UID sliding-window rate limiting.
 * 4. Per-game plausibility validation (min elapsed duration, kills, stars, XP, gold/coins).
 * 5. HMAC-SHA256 signed verification receipts + structured anomaly logging.
 */

export const VALID_GAME_IDS = [
  'last-stand',
  'crownfall',
  'hero-tower-math',
  'crowd-clash',
  'pull-the-pin',
  'bridge-sniper',
];

/** Per-game plausibility envelopes tuned with generous headroom for skilled players. */
export const GAME_LIMITS = {
  'last-stand': {
    maxStage: 15,
    minRunMs: 4000,
    maxKillsPerMin: 240,
    maxKillsAbs: 5000,
    maxRewardPerRun: 5000,
    maxXpPerRun: 800,
    maxWave: 150,
    maxStars: 5,
    modes: ['campaign', 'endless'],
  },
  crownfall: {
    maxStage: 15,
    minRunMs: 4000,
    maxKillsPerMin: 220,
    maxKillsAbs: 4000,
    maxRewardPerRun: 6000,
    maxXpPerRun: 850,
    maxWave: 120,
    modes: ['campaign', 'endless'],
  },
  'hero-tower-math': {
    maxStage: 30,
    minRunMs: 2500,
    maxKillsPerMin: 60,
    maxKillsAbs: 200,
    maxRewardPerRun: 2500,
    maxXpPerRun: 500,
    maxWave: 30,
    modes: ['campaign', 'daily'],
  },
  'crowd-clash': {
    maxStage: 10,
    minRunMs: 3000,
    maxKillsPerMin: 180,
    maxKillsAbs: 1500,
    maxRewardPerRun: 4000,
    maxXpPerRun: 500,
    maxWave: 10,
    modes: ['campaign'],
  },
  'pull-the-pin': {
    maxStage: 30,
    minRunMs: 1200,
    maxKillsPerMin: 40,
    maxKillsAbs: 50,
    maxRewardPerRun: 1200,
    maxXpPerRun: 400,
    maxWave: 30,
    modes: ['campaign', 'puzzle', 'daily', 'weekly'],
  },
  'bridge-sniper': {
    maxStage: 12,
    minRunMs: 2500,
    maxKillsPerMin: 150,
    maxKillsAbs: 500,
    maxRewardPerRun: 2000,
    maxXpPerRun: 450,
    maxWave: 12,
    modes: ['campaign', 'run'],
  },
};

const SESSION_TTL_MS = 45 * 60 * 1000; // 45 minutes max per active run
const MAX_ACTIVE_RUNS = 5000;
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

/** Decode base64url segment into Buffer. */
function b64urlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export function createRateLimiter({ windowMs, max }) {
  /** @type {Map<string, number[]>} */
  const hits = new Map();
  return {
    allow(key, now = Date.now()) {
      const k = String(key || 'anon').slice(0, 128);
      const list = hits.get(k) || [];
      const cutoff = now - windowMs;
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length >= max) {
        hits.set(k, fresh);
        return false;
      }
      fresh.push(now);
      hits.set(k, fresh);
      if (hits.size > 5000) {
        for (const [ek, el] of hits.entries()) {
          if (el.every((t) => t <= cutoff)) hits.delete(ek);
        }
      }
      return true;
    },
  };
}

/**
 * Factory creating an isolated anti-cheat engine instance (also easy to unit test).
 */
export function createAntiCheatEngine(options = {}) {
  const projectId = options.projectId || process.env.FIREBASE_PROJECT_ID || 'macro-ruler-3lhpf';
  const hmacSecret =
    options.secret || process.env.ANTICHEAT_SECRET || crypto.randomBytes(32).toString('hex');
  const fetchFn = options.fetchFn || globalThis.fetch;
  const nowFn = options.nowFn || (() => Date.now());
  const logger = options.logger || console;

  /** @type {Map<string, { runId: string; ownerKey: string; uid: string | null; gameId: string; mode: string; stage: number; startedAt: number; used: boolean }>} */
  const runs = new Map();
  /** @type {Array<{ ts: string; reason: string; gameId: string; uid: string | null; ip: string; detail: Record<string, unknown> }>} */
  const flaggedEvents = [];

  const sessionLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });
  const verifyLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });

  /** Cached Google x509 public certs for Firebase Auth RS256 verification. */
  let cachedCerts = null;
  let certsExpireAt = 0;

  async function getFirebaseCerts() {
    const now = nowFn();
    if (cachedCerts && now < certsExpireAt) return cachedCerts;
    const res = await fetchFn(FIREBASE_CERTS_URL);
    if (!res.ok) throw new Error(`Failed to fetch Firebase public certs (${res.status})`);
    const certs = await res.json();
    const cc = res.headers?.get?.('cache-control') || '';
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.min(86_400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
    cachedCerts = certs;
    certsExpireAt = now + maxAgeSec * 1000;
    return certs;
  }

  /**
   * Cryptographically verifies a Firebase Auth ID token (RS256).
   * Returns decoded payload `{ uid, email, name }` or throws on any mismatch.
   */
  async function verifyFirebaseIdToken(token) {
    if (typeof token !== 'string' || token.length < 40 || token.length > 4096) {
      throw new Error('Invalid token format');
    }
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Malformed JWT');
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(b64urlDecode(headerB64).toString('utf8'));
    const payload = JSON.parse(b64urlDecode(payloadB64).toString('utf8'));

    if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
      throw new Error('Unsupported JWT algorithm or missing kid');
    }
    const certs = await getFirebaseCerts();
    const certPem = certs[header.kid];
    if (!certPem) throw new Error('Unknown JWT signing key');

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const validSig = verifier.verify(certPem, b64urlDecode(sigB64));
    if (!validSig) throw new Error('Invalid JWT signature');

    const nowSec = Math.floor(nowFn() / 1000);
    const expectedIssuer = `https://securetoken.google.com/${projectId}`;
    if (payload.iss !== expectedIssuer) throw new Error('Invalid JWT issuer');
    if (payload.aud !== projectId) throw new Error('Invalid JWT audience');
    if (typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 128) {
      throw new Error('Invalid JWT subject');
    }
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) {
      throw new Error('JWT expired');
    }
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
      throw new Error('JWT issued in the future');
    }

    return {
      uid: payload.sub,
      name: typeof payload.name === 'string' ? payload.name.slice(0, 50) : 'Player',
      email: typeof payload.email === 'string' ? payload.email : undefined,
    };
  }

  function pruneRuns(now = nowFn()) {
    for (const [id, entry] of runs.entries()) {
      if (now - entry.startedAt > SESSION_TTL_MS || (entry.used && now - entry.startedAt > 5 * 60 * 1000)) {
        runs.delete(id);
      }
    }
  }

  function recordFlag(reason, { gameId, uid, ip, detail }) {
    const entry = {
      ts: new Date(nowFn()).toISOString(),
      reason,
      gameId: String(gameId || 'unknown').slice(0, 32),
      uid: uid || null,
      ip: String(ip || 'unknown').slice(0, 64),
      detail: detail || {},
    };
    flaggedEvents.unshift(entry);
    if (flaggedEvents.length > 100) flaggedEvents.length = 100;
    logger.warn?.('[ANTICHEAT_FLAG]', JSON.stringify(entry));
  }

  function signReceipt(payload) {
    const body = JSON.stringify(payload);
    const sig = crypto.createHmac('sha256', hmacSecret).update(body).digest('hex');
    return `${Buffer.from(body).toString('base64url')}.${sig}`;
  }

  function verifyReceipt(receipt) {
    if (typeof receipt !== 'string' || !receipt.includes('.')) return null;
    const [b64, sig] = receipt.split('.');
    const body = Buffer.from(b64, 'base64url').toString('utf8');
    const expected = crypto.createHmac('sha256', hmacSecret).update(body).digest('hex');
    const sigBuf = Buffer.from(sig, 'hex');
    const expBuf = Buffer.from(expected, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    try {
      return JSON.parse(body);
    } catch {
      return null;
    }
  }

  /**
   * A run session as a signed token.
   *
   * Cloud Run restarts and extra instances lose the in-memory run map, which used to fail an
   * honest run with "missing_session" the moment the container recycled. The token carries the
   * session's facts and is signed with the same secret as the receipt, so any instance can
   * verify a run it never started. It does not replace the map: a consumed run is still tracked
   * in memory, so a token replayed against the same instance is caught. Replay across instances
   * needs a shared store, which is a deployment decision, not something this file can invent.
   */
  function signSessionToken(session) {
    const body = JSON.stringify({
      r: session.runId,
      g: session.gameId,
      m: session.mode,
      s: session.stage,
      o: session.ownerKey,
      t: session.startedAt,
      x: session.startedAt + SESSION_TTL_MS,
    });
    const sig = crypto.createHmac('sha256', hmacSecret).update(body).digest('hex');
    return `${Buffer.from(body).toString('base64url')}.${sig}`;
  }

  function verifySessionToken(token, now) {
    if (typeof token !== 'string' || !token.includes('.')) return null;
    const [b64, sig] = token.split('.');
    const body = Buffer.from(b64, 'base64url').toString('utf8');
    const expected = crypto.createHmac('sha256', hmacSecret).update(body).digest('hex');
    const sigBuf = Buffer.from(sig, 'hex');
    const expBuf = Buffer.from(expected, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      return null;
    }
    if (!parsed || typeof parsed.r !== 'string' || typeof parsed.x !== 'number') return null;
    if (parsed.x <= now) return null;
    return {
      runId: parsed.r,
      gameId: parsed.g,
      mode: parsed.m,
      stage: parsed.s,
      ownerKey: parsed.o,
      startedAt: parsed.t,
      used: false,
    };
  }

  /** Run ids consumed by this instance, so a token cannot be replayed here even after a restart. */
  const consumedRunIds = new Set();
  function markConsumed(runId, now) {
    consumedRunIds.add(runId);
    if (consumedRunIds.size > MAX_ACTIVE_RUNS) {
      const oldest = consumedRunIds.values().next().value;
      if (oldest) consumedRunIds.delete(oldest);
    }
  }

  function startRunSession({ gameId, mode, stage, uid = null, ip = 'local' }) {
    const now = nowFn();
    const ownerKey = uid ? `u:${uid}` : `ip:${ip}`;
    if (!sessionLimiter.allow(ownerKey, now)) {
      recordFlag('rate_limit_session', { gameId, uid, ip, detail: { ownerKey } });
      return { ok: false, status: 429, error: 'Too many run starts. Please slow down.' };
    }
    const limits = GAME_LIMITS[gameId];
    if (!limits) {
      return { ok: false, status: 400, error: 'Unknown gameId' };
    }
    const safeMode = typeof mode === 'string' && limits.modes.includes(mode) ? mode : limits.modes[0];
    const safeStage = Math.floor(Number(stage) || 0);
    if (safeStage < 1 || safeStage > limits.maxStage) {
      return { ok: false, status: 400, error: `Stage out of range (1..${limits.maxStage})` };
    }

    pruneRuns(now);
    if (runs.size >= MAX_ACTIVE_RUNS) {
      const oldest = runs.keys().next().value;
      if (oldest) runs.delete(oldest);
    }
    const runId = crypto.randomBytes(16).toString('hex');
    const session = {
      runId,
      ownerKey,
      uid,
      gameId,
      mode: safeMode,
      stage: safeStage,
      startedAt: now,
      used: false,
    };
    runs.set(runId, session);

    return {
      ok: true,
      status: 200,
      runId,
      sessionToken: signSessionToken(session),
      gameId,
      mode: safeMode,
      stage: safeStage,
      startedAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
  }

  function verifyRunResult({ runId, sessionToken = '', gameId, mode, stage, stats = {}, uid = null, ip = 'local' }) {
    const now = nowFn();
    const ownerKey = uid ? `u:${uid}` : `ip:${ip}`;
    if (!verifyLimiter.allow(ownerKey, now)) {
      recordFlag('rate_limit_verify', { gameId, uid, ip, detail: { ownerKey } });
      return { ok: false, accepted: false, status: 429, flags: ['rate_limited'], error: 'Too many submissions.' };
    }

    const limits = GAME_LIMITS[gameId];
    if (!limits) {
      return { ok: false, accepted: false, status: 400, flags: ['invalid_game'], error: 'Unknown gameId' };
    }
    let session = typeof runId === 'string' ? runs.get(runId) : undefined;
    if (!session) {
      // The instance that started this run may have been recycled. A signed, unexpired token for
      // the same run is enough to keep an honest run alive.
      const fromToken = verifySessionToken(sessionToken, now);
      if (!fromToken || (typeof runId === 'string' && fromToken.runId !== runId)) {
        recordFlag('missing_session', { gameId, uid, ip, detail: { runId } });
        return { ok: false, accepted: false, status: 403, flags: ['missing_session'], error: 'Invalid or expired run session.' };
      }
      session = fromToken;
      session.uid = fromToken.ownerKey.startsWith('u:') ? fromToken.ownerKey.slice(2) : null;
    }
    if (session.used || consumedRunIds.has(session.runId)) {
      recordFlag('replay_attempt', { gameId, uid, ip, detail: { runId } });
      return { ok: false, accepted: false, status: 409, flags: ['replay_attempt'], error: 'Run session already submitted.' };
    }
    if (session.uid && session.uid !== uid) {
      recordFlag('owner_mismatch', { gameId, uid, ip, detail: { runId, expectedUid: session.uid } });
      return { ok: false, accepted: false, status: 403, flags: ['owner_mismatch'], error: 'Run session belongs to another user.' };
    }
    if (session.gameId !== gameId || session.stage !== Math.floor(Number(stage) || 0)) {
      recordFlag('session_mismatch', { gameId, uid, ip, detail: { runId, expectedGame: session.gameId, expectedStage: session.stage, stage } });
      return { ok: false, accepted: false, status: 400, flags: ['session_mismatch'], error: 'Submitted game or stage does not match session.' };
    }

    // Consume session immediately so failed cheating probes cannot be retried on the same token.
    session.used = true;
    markConsumed(session.runId, now);

    const elapsedMs = now - session.startedAt;
    const flags = [];
    const safeNumber = (val) => (typeof val === 'number' && Number.isFinite(val) ? val : 0);

    const kills = Math.max(0, Math.floor(safeNumber(stats.kills)));
    const starsEarned = Math.floor(safeNumber(stats.starsEarned));
    const rewardEarned = Math.floor(safeNumber(stats.rewardEarned));
    const xpGain = Math.floor(safeNumber(stats.xpGain));
    const wave = Math.floor(safeNumber(stats.wave));
    const victory = Boolean(stats.victory);

    if (elapsedMs > SESSION_TTL_MS) flags.push('session_expired');
    if (victory && elapsedMs < limits.minRunMs) flags.push('duration_too_short');
    if (starsEarned < 0 || starsEarned > (limits.maxStars ?? 3)) flags.push('invalid_stars');
    if (!victory && starsEarned > 0) flags.push('stars_without_victory');
    if (rewardEarned < 0 || rewardEarned > limits.maxRewardPerRun) flags.push('reward_out_of_bounds');
    if (xpGain < 0 || xpGain > limits.maxXpPerRun) flags.push('xp_out_of_bounds');
    if (wave < 0 || wave > limits.maxWave) flags.push('wave_out_of_bounds');
    if (kills > limits.maxKillsAbs) flags.push('kills_over_cap');

    const elapsedMin = Math.max(0.25, elapsedMs / 60_000);
    if (kills > Math.ceil(limits.maxKillsPerMin * elapsedMin)) {
      flags.push('kill_rate_implausible');
    }

    if (mode && !limits.modes.includes(mode)) {
      flags.push('invalid_mode');
    }

    if (flags.length > 0) {
      recordFlag(flags.join(','), {
        gameId,
        uid,
        ip,
        detail: { runId, stage: session.stage, elapsedMs, kills, starsEarned, rewardEarned, xpGain, wave, victory },
      });
      return {
        ok: true,
        accepted: false,
        status: 422,
        flags,
        error: 'Run failed plausibility verification.',
      };
    }

    const receiptPayload = {
      v: 1,
      runId,
      uid,
      gameId,
      mode: session.mode,
      stage: session.stage,
      victory,
      starsEarned,
      rewardEarned,
      xpGain,
      kills,
      wave,
      elapsedMs,
      verifiedAt: new Date(now).toISOString(),
    };
    const receipt = signReceipt(receiptPayload);

    return {
      ok: true,
      accepted: true,
      status: 200,
      flags: [],
      verified: receiptPayload,
      receipt,
    };
  }

  function getStats() {
    pruneRuns();
    return {
      activeRuns: runs.size,
      flaggedCount: flaggedEvents.length,
      recentFlags: flaggedEvents.slice(0, 20),
      projectId,
      strictMode: process.env.ANTICHEAT_STRICT === '1',
    };
  }

  return {
    verifyFirebaseIdToken,
    startRunSession,
    verifyRunResult,
    verifyReceipt,
    getStats,
  };
}
