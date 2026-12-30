/**
 * A serial queue for saves that must not overlap.
 *
 * Tasks run one at a time in the order they were added. A task that throws is contained: the queue
 * keeps accepting work, because one failed save must not stop the next one for the rest of the
 * session.
 */
export interface SerialQueue {
  run(task: () => Promise<void>): Promise<void>;
  /** Number of tasks still queued or running. */
  size(): number;
}

export function createSerialQueue(onError?: (error: unknown) => void): SerialQueue {
  let tail: Promise<void> = Promise.resolve();
  let pending = 0;
  return {
    run(task) {
      pending++;
      tail = tail
        .then(task)
        .catch((error) => {
          onError?.(error);
        })
        .finally(() => {
          pending--;
        });
      return tail;
    },
    size() {
      return pending;
    },
  };
}
