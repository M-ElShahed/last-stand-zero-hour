/**
 * Reading a player's own document, and refusing to write it before it was read.
 *
 * Firestore answers a listener that cannot reach the server with "no such document", marked only by
 * `fromCache`. Taken at its word, a returning player on a bad connection looks like a new one, and the
 * save that follows puts the device's empty profile over the account's real progress.
 */

export const ACCOUNT_UNREAD = 'account-unread';

interface DocSnapshot {
  exists(): boolean;
  data(): unknown;
  metadata: { fromCache: boolean };
}

const readPaths = new Set<string>();
/** How many listeners hold each document: the hub and a game can both watch the same one. */
const watchers = new Map<string, number>();

/**
 * The listener for one account document. It has to be given metadata changes: when the server confirms
 * that a player really is new, nothing but the metadata changes.
 */
export function accountDocListener<T>(
  path: string,
  onData: (data: T | null) => void,
  onError: (err: Error) => void
): { next: (snap: DocSnapshot) => void; stop: () => void } {
  watchers.set(path, (watchers.get(path) ?? 0) + 1);
  let last: string | undefined;
  const next = (snap: DocSnapshot) => {
    if (!snap.metadata.fromCache) readPaths.add(path);
    const unread = !readPaths.has(path);
    const data = snap.exists() && !unread ? (snap.data() as T) : null;
    const now = unread ? ACCOUNT_UNREAD : JSON.stringify(data);
    if (now === last) return;
    last = now;
    if (unread) onError(new Error(ACCOUNT_UNREAD));
    else onData(data);
  };
  // Signing out drops every listener, and with the last one goes the right to write: another device
  // may play on this account before it is opened here again.
  const stop = () => {
    const left = (watchers.get(path) ?? 1) - 1;
    watchers.set(path, left);
    if (left <= 0) readPaths.delete(path);
  };
  return { next, stop };
}

export function assertAccountRead(path: string): void {
  if (!readPaths.has(path)) throw new Error(ACCOUNT_UNREAD);
}
