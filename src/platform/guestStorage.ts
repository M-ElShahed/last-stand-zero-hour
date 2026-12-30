/**
 * Saving the guest profile to the browser.
 *
 * `localStorage.setItem` throws when the origin is out of quota, and touching `localStorage` at all
 * throws when storage is blocked. The old code caught that, did nothing, and reported success, so a
 * guest could be told their progress was saved and lose it on the next reload. A save that did not
 * happen has to be able to say so.
 */
export type GuestSaveFailure = 'quota' | 'unavailable';

export interface GuestSaveResult {
  ok: boolean;
  reason?: GuestSaveFailure;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { name?: string; code?: number };
  return (
    candidate.name === 'QuotaExceededError' ||
    candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    candidate.code === 22 ||
    candidate.code === 1014
  );
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // Reading the property itself throws when storage is blocked.
    return null;
  }
}

export function saveGuestProfile(
  key: string,
  profile: unknown,
  storage: Storage | null | undefined = undefined
): GuestSaveResult {
  const target = storage === undefined ? defaultStorage() : storage;
  if (!target) return { ok: false, reason: 'unavailable' };
  try {
    target.setItem(key, JSON.stringify(profile));
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: isQuotaError(err) ? 'quota' : 'unavailable' };
  }
}

/** What the player is told when the guest profile could not be written. */
export function guestSaveMessage(reason: GuestSaveFailure | undefined, isAr: boolean): string {
  if (reason === 'quota') {
    return isAr
      ? 'مساحة التخزين على الجهاز اتملّت — تقدّمك مش بيتحفظ، وهيرجع لآخر حفظ لما تعمل reload.'
      : "This device is out of storage, so your progress is not being saved. It will go back to the last saved point on reload.";
  }
  return isAr
    ? 'التخزين متقفل في المتصفح ده — تقدّمك مش بيتحفظ، وهيرجع لآخر حفظ لما تعمل reload.'
    : 'Storage is blocked in this browser, so your progress is not being saved. It will go back to the last saved point on reload.';
}
