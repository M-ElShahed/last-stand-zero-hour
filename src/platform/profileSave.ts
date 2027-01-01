/**
 * The save decision, separate from the screen that makes it.
 *
 * `persistProfile` used to be the only place that knew whether a save happened, and it was covered
 * by tests that injected a save function returning false - so the real path could be broken and the
 * suite stayed green. This module is that decision as a function: it takes the writers, calls them,
 * and says whether the profile reached the device or the account.
 */
import type { GuestSaveResult } from './guestStorage';
import { isAccountReadConfirmed } from './profileWriteGate';

export type ProfileSaveFailure = 'quota' | 'unavailable' | 'cloud' | 'unconfirmed';

export interface ProfileSaveOutcome {
  ok: boolean;
  reason?: ProfileSaveFailure;
  /** The thrown value on the cloud path, for the crash report. */
  error?: unknown;
  /** The profile saved, but the run could not be recorded. Not a failed save. */
  runRecordFailed?: boolean;
}

export interface ProfileSavePlan {
  /** Null or undefined means guest play: the device is the only store. */
  ownerId?: string | null;
  /** The document this save writes, as `collection/uid`. The gate is keyed to it. */
  readKey?: string;
  writeGuest: () => GuestSaveResult;
  writeCloud: () => Promise<void>;
  /** Written only after the account write has landed. */
  cacheAccount?: () => void;
  recordRun?: () => Promise<void>;
}

export async function runProfileSave(plan: ProfileSavePlan): Promise<ProfileSaveOutcome> {
  if (!plan.ownerId) {
    const guest = plan.writeGuest();
    return guest.ok ? { ok: true } : { ok: false, reason: guest.reason };
  }
  // A cached snapshot or a failed read is not the account. Until a server-confirmed read has
  // landed, an account write would hand the server whatever the device happens to hold.
  if (!plan.readKey || !isAccountReadConfirmed(plan.readKey)) return { ok: false, reason: 'unconfirmed' };
  try {
    await plan.writeCloud();
    // After the write, never before: a cache that says "saved" while the account never got it
    // survives a reload and turns a failed save into a lost purchase.
    plan.cacheAccount?.();
  } catch (error) {
    return { ok: false, reason: 'cloud', error };
  }
  if (plan.recordRun) {
    try {
      await plan.recordRun();
    } catch {
      // The profile is saved; losing the run record must not roll the save back and tell the player
      // their progress did not land.
      return { ok: true, runRecordFailed: true };
    }
  }
  return { ok: true };
}
