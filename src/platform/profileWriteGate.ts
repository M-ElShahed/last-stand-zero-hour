/**
 * The one gate every account write passes through.
 *
 * Firestore hands back a CACHED snapshot after a dropped connection, and for a document the cache
 * has never seen that snapshot reports `exists() === false` - the same answer as a brand-new
 * account. Treating that as "new player" seeds the account from the device and writes it, which can
 * replace a real balance and stage count with a smaller one. A failed read has the same shape.
 *
 * So the gate starts closed and only a server-confirmed snapshot opens it. Every write path - the
 * seed on a null, the run-end save, the save queue, the Hub's gold grant - either passes through
 * here or throws `UnconfirmedProfileWriteError`.
 */
export class UnconfirmedProfileWriteError extends Error {
  constructor() {
    super('profile-write-before-a-server-confirmed-read');
    this.name = 'UnconfirmedProfileWriteError';
  }
}

let confirmed = false;

/** Opened by a snapshot with `metadata.fromCache === false`, closed by a failed read. */
export function setProfileReadConfirmed(value: boolean): void {
  confirmed = value;
}

export function isProfileReadConfirmed(): boolean {
  return confirmed;
}

/** For tests: forget the gate state. */
export function resetProfileReadConfirmation(): void {
  confirmed = false;
}
