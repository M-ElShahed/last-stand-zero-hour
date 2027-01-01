import type { PlayableGameId } from '../../platform/types';

export interface RunSessionHandle {
  runId: string;
  /**
   * The session as a signed token. The server's run map lives in memory, so a Cloud Run restart
   * loses it; the token is what lets another instance finish an honest run. Absent when the
   * server is an older build, in which case verification falls back to the run id alone.
   */
  sessionToken?: string;
  gameId: PlayableGameId;
  mode: string;
  stage: number;
  startedAt: number;
  /** The server's own date (UTC, YYYY-MM-DD). Absent when it sent no time, never filled from this device. */
  serverDay?: string;
  expiresAt: number;
}

export interface RunVerificationPayload {
  kills?: number;
  starsEarned?: number;
  rewardEarned?: number;
  xpGain?: number;
  wave?: number;
  victory?: boolean;
}

export interface RunVerificationResult {
  ok: boolean;
  accepted: boolean;
  offlineFallback?: boolean;
  flags: string[];
  receipt?: string;
  error?: string;
}

/**
 * Starts a server-tracked run session nonce to prevent replay attacks and impossible run claims.
 * Gracefully returns null if the backend API is unreachable (e.g., offline or static Vite preview).
 */
export async function startAntiCheatSession(params: {
  gameId: PlayableGameId;
  mode: string;
  stage: number;
  idToken?: string | null;
}): Promise<RunSessionHandle | null> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.idToken) headers.Authorization = `Bearer ${params.idToken}`;
    const res = await fetch('/api/anticheat/session', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        gameId: params.gameId,
        mode: params.mode,
        stage: params.stage,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RunSessionHandle> & { ok?: boolean; sessionToken?: string };
    if (!data.ok || !data.runId) return null;
    return {
      runId: data.runId,
      sessionToken: typeof data.sessionToken === 'string' ? data.sessionToken : undefined,
      gameId: params.gameId,
      mode: data.mode || params.mode,
      stage: data.stage || params.stage,
      startedAt: data.startedAt || Date.now(),
      serverDay: data.startedAt ? new Date(data.startedAt).toISOString().slice(0, 10) : undefined,
      expiresAt: data.expiresAt || Date.now() + 30 * 60 * 1000,
    };
  } catch {
    return null;
  }
}

/**
 * Submits a finished run to the server plausibility verifier.
 * If the API is unavailable (offline / static dev server), marks offlineFallback=true
 * so local/guest play is never interrupted.
 */
export async function verifyAntiCheatRun(params: {
  session: RunSessionHandle | null;
  gameId: PlayableGameId;
  mode: string;
  stage: number;
  stats: RunVerificationPayload;
  idToken?: string | null;
}): Promise<RunVerificationResult> {
  if (!params.session) {
    return { ok: true, accepted: true, offlineFallback: true, flags: [] };
  }
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.idToken) headers.Authorization = `Bearer ${params.idToken}`;
    const res = await fetch('/api/anticheat/verify-run', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        runId: params.session.runId,
        sessionToken: params.session.sessionToken,
        gameId: params.gameId,
        mode: params.mode,
        stage: params.stage,
        stats: params.stats,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<RunVerificationResult>;
    if (res.status === 404 || res.status === 502 || res.status === 503) {
      return { ok: true, accepted: true, offlineFallback: true, flags: [] };
    }
    return {
      ok: Boolean(data.ok),
      accepted: Boolean(data.accepted),
      flags: Array.isArray(data.flags) ? data.flags : [],
      receipt: typeof data.receipt === 'string' ? data.receipt : undefined,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch {
    return { ok: true, accepted: true, offlineFallback: true, flags: [] };
  }
}
