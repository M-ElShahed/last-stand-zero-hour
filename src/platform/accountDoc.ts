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
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}

const readPaths = new Set<string>();

/**
 * The listener for one account document. It has to be given metadata changes: when the server confirms
 * that a player really is new, nothing but the metadata changes.
 */
export function accountDocListener<T>(
  path: string,
  onData: (data: T | null) => void,
  onError: (err: Error) => void
): (snap: DocSnapshot) => void {
  // A new listener starts over: another device may have played since this one last looked.
  readPaths.delete(path);
  let last: string | undefined;
  return (snap) => {
    const { fromCache, hasPendingWrites } = snap.metadata;
    if (!fromCache || (snap.exists() && !hasPendingWrites)) readPaths.add(path);
    const unread = !readPaths.has(path);
    const data = snap.exists() && !unread ? (snap.data() as T) : null;
    const now = unread ? ACCOUNT_UNREAD : JSON.stringify(data);
    if (now === last) return;
    last = now;
    if (unread) onError(new Error(ACCOUNT_UNREAD));
    else onData(data);
  };
}

export function assertAccountRead(path: string): void {
  if (!readPaths.has(path)) throw new Error(ACCOUNT_UNREAD);
}
