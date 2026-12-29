/**
 * One read per key, shared by whoever asks for it while it is in flight.
 *
 * The Hall of Fame's warm read was fired when the game opened and its result thrown away, so the
 * trophy tap issued a second read of the same documents. On a cold session the tap lands while the
 * warm read is still opening the Firestore channel, and the player pays for both. Measured on the
 * live build: about 6.5s to the first row on a cold session, no better than before the warm-up
 * shipped, because the modal never consumed what had been warmed.
 *
 * This keeps the in-flight promise, and the settled one for a short while after, so the second
 * caller joins the first read instead of starting another. A failed read is not kept: the next
 * caller tries again rather than being handed a stale failure.
 */
export interface ReadCache<T> {
  read(key: string, load: () => Promise<T>, nowMs: number): Promise<T>;
  clear(key?: string): void;
}

interface Entry<T> {
  promise: Promise<T>;
  startedAt: number;
}

export function createReadCache<T>(ttlMs: number): ReadCache<T> {
  const entries = new Map<string, Entry<T>>();

  return {
    read(key, load, nowMs) {
      const existing = entries.get(key);
      if (existing && nowMs - existing.startedAt <= ttlMs) return existing.promise;

      const startedAt = nowMs;
      const promise = load().catch((err: unknown) => {
        // A failure is not a result: drop it so the next caller reads again.
        if (entries.get(key)?.promise === promise) entries.delete(key);
        throw err;
      });
      entries.set(key, { promise, startedAt });
      return promise;
    },
    clear(key) {
      if (key === undefined) entries.clear();
      else entries.delete(key);
    },
  };
}
