/**
 * The one gate every account write passes through.
 *
 * Firestore hands back a CACHED snapshot after a dropped connection, and for a document the cache
 * has never seen that snapshot reports `exists() === false` - the same answer as a brand-new
 * account. Treating that as "new player" seeds the account from the device and writes it, which can
 * replace a real balance and stage count with a smaller one. A failed read has the same shape.
 *
 * So the gate starts closed and only a server-confirmed snapshot for a given account opens it. It is
 * keyed to the account, because one account's confirmed read must not license the next account's
 * writes: a switch from A to B leaves A's confirmation behind, and B's writes must still wait.
 *
 * The gate is what makes gold safe to write as it stands. Gold is spent, so it is never clamped;
 * instead nothing writes it before the account itself has been read from the server.
 */
export class UnconfirmedProfileWriteError extends Error {
  constructor() {
    super('profile-write-before-a-server-confirmed-read');
    this.name = 'UnconfirmedProfileWriteError';
  }
}

/** The account whose profile a server-confirmed read has landed for, or null. */
let confirmedFor: string | null = null;

export function setProfileReadConfirmed(ownerId: string | null): void {
  confirmedFor = ownerId && ownerId.length > 0 ? ownerId : null;
}

/** With an id: is this account's profile confirmed? Without: is any? */
export function isProfileReadConfirmed(ownerId?: string | null): boolean {
  if (ownerId === undefined) return confirmedFor !== null;
  return confirmedFor !== null && confirmedFor === ownerId;
}

/** For tests: forget the gate state. */
export function resetProfileReadConfirmation(): void {
  confirmedFor = null;
}
