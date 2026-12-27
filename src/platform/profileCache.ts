const memoryProfiles = new Map<string, unknown>();

/** Where the profile handed to a mount came from: the player's own cached copy, a guest profile, or
 *  nothing but the defaults. Only the first two can be shown before Firestore answers. */
export type CachedProfileSource = 'account' | 'guest' | 'none';

export function cachedProfileSource(
  namespace: string,
  uid: string | undefined,
  guestKey: string
): CachedProfileSource {
  if (uid) {
    const mem = memoryProfiles.get(`${namespace}:${uid}`);
    if (mem && typeof mem === 'object') return 'account';
    try {
      if (localStorage.getItem(`${guestKey}_uid_${uid}`)) return 'account';
    } catch {
      /* storage unavailable */
    }
  }
  try {
    if (localStorage.getItem(guestKey)) return 'guest';
  } catch {
    /* storage unavailable */
  }
  return 'none';
}

/**
 * Restores the last known profile synchronously on component remount (e.g. Back -> Re-enter),
 * preventing signed-in players from briefly seeing the default hero before Firestore resolves.
 */
export function loadCachedProfile<T extends object>(
  namespace: string,
  uid: string | undefined,
  guestKey: string,
  createInitial: () => T
): T {
  if (uid) {
    const cacheKey = `${namespace}:${uid}`;
    const mem = memoryProfiles.get(cacheKey);
    if (mem && typeof mem === 'object') {
      return { ...createInitial(), ...(mem as Partial<T>), ownerId: uid };
    }
    try {
      const raw = localStorage.getItem(`${guestKey}_uid_${uid}`);
      if (raw) {
        return { ...createInitial(), ...(JSON.parse(raw) as Partial<T>), ownerId: uid };
      }
    } catch {
      /* ignore corrupt storage */
    }
  }

  try {
    const raw = localStorage.getItem(guestKey);
    if (raw) {
      return { ...createInitial(), ...(JSON.parse(raw) as Partial<T>), ownerId: '' };
    }
  } catch {
    /* ignore corrupt guest storage */
  }

  return createInitial();
}

export function saveCachedAccountProfile<T>(
  namespace: string,
  uid: string,
  guestKey: string,
  doc: T
): void {
  memoryProfiles.set(`${namespace}:${uid}`, doc);
  try {
    localStorage.setItem(`${guestKey}_uid_${uid}`, JSON.stringify(doc));
  } catch {
    /* ignore storage quota */
  }
}
