/**
 * Runs that finished before the account answered.
 *
 * A signed-in player can finish a run while the account read is still failing. The run's gains cannot
 * be added to a profile nobody has read yet, so they wait here as pure functions and are applied, in
 * order, to the profile the read returns. The queue lives in memory: a run that finishes while the
 * read is failing is lost if the page closes first. That is a product decision, not an oversight, and
 * this module is where its shape is written down and tested.
 */
export type ProfileSettle<T> = (current: T) => T;

/** Apply queued runs in the order they finished: the last run's numbers must win, not the first's. */
export function applyUnsettled<T>(settles: ReadonlyArray<ProfileSettle<T>>, current: T): T {
  return settles.reduce((cur, settle) => settle(cur), current);
}

export interface UnsettledRuns<T> {
  push: (settle: ProfileSettle<T>) => void;
  /** Everything queued, in order, and the queue is empty afterwards. */
  take: () => ProfileSettle<T>[];
  clear: () => void;
  size: () => number;
}

export function createUnsettledRuns<T>(): UnsettledRuns<T> {
  let queue: ProfileSettle<T>[] = [];
  return {
    push: (settle) => {
      queue.push(settle);
    },
    take: () => {
      const taken = queue;
      queue = [];
      return taken;
    },
    clear: () => {
      queue = [];
    },
    size: () => queue.length,
  };
}
