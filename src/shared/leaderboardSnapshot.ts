/**
 * The last leaderboard a player saw, kept on the device.
 *
 * The Hall of Fame's first read on a cold session pays for the Firestore channel inside the tap:
 * measured on the shipped build at 4.4 to 15.5 seconds, median about 8.2, against 7 to 9 ms warm.
 * Warming the channel early is the real fix; this is the other half, so the panel has something to
 * show on its first frame instead of an empty loading line while that read lands.
 *
 * A snapshot is not a source of truth: it is drawn immediately and replaced by the live read. It
 * carries its save time so the panel can say how old it is rather than pretending it is current.
 */

export interface LeaderboardSnapshot<T> {
  savedAt: number;
  rows: T[];
}

const STORAGE_KEY = 'ls-leaderboard-snapshot-v1';
/** A week-old board is still better than an empty screen, but it should not be shown as current. */
export const SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ROWS = 20;

type SnapshotStore = Record<string, LeaderboardSnapshot<unknown>>;

function readStore(): SnapshotStore {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as SnapshotStore) : {};
  } catch {
    return {};
  }
}

export function writeLeaderboardSnapshot<T>(key: string, rows: T[], nowMs: number = Date.now()): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const store = readStore();
    store[key] = { savedAt: nowMs, rows: rows.slice(0, MAX_ROWS) };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* storage can be blocked or full; the panel then simply has no snapshot to draw */
  }
}

export function readLeaderboardSnapshot<T>(
  key: string,
  nowMs: number = Date.now(),
  maxAgeMs: number = SNAPSHOT_MAX_AGE_MS
): LeaderboardSnapshot<T> | null {
  const entry = readStore()[key];
  if (!entry || !Array.isArray(entry.rows)) return null;
  if (nowMs - entry.savedAt > maxAgeMs) return null;
  return { savedAt: entry.savedAt, rows: entry.rows as T[] };
}

export function clearLeaderboardSnapshots(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignored */
  }
}
