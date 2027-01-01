/**
 * The one gate every account write passes through, keyed by the document it writes.
 *
 * Firestore hands back a CACHED snapshot after a dropped connection, and for a document the cache
 * has never seen that snapshot reports `exists() === false` - the same answer as a brand-new
 * account. Treating that as "new player" seeds the account from the device and writes it, which can
 * replace a real balance and stage count with a smaller one. A failed read has the same shape.
 *
 * So the gate starts closed, and only a server-confirmed snapshot of that exact document opens it.
 * It is keyed per collection and account: one document's confirmed read must never license a write
 * to another, and one account's read must never license the next account's.
 *
 * The gate is what makes gold safe to write as it stands. Gold is spent, so it is never clamped;
 * instead nothing writes it before that account document has been read from the server.
 */
export class UnconfirmedProfileWriteError extends Error {
  constructor() {
    super('account-write-before-a-server-confirmed-read');
    this.name = 'UnconfirmedProfileWriteError';
  }
}

const confirmed = new Set<string>();

export function accountReadKey(collection: string, uid: string): string {
  return `${collection}/${uid}`;
}

/** Opened by a snapshot with `metadata.fromCache === false` for that document. */
export function setAccountReadConfirmed(key: string): void {
  if (key) confirmed.add(key);
}

export function isAccountReadConfirmed(key: string): boolean {
  return confirmed.has(key);
}

/** Sign-out: no document is confirmed any more. */
export function forgetAccountReads(): void {
  confirmed.clear();
}

/** For tests. */
export function resetAccountReadConfirmation(): void {
  confirmed.clear();
}
