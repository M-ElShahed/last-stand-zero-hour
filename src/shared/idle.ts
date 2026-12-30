/**
 * Run a task when the browser is idle, once.
 *
 * Used to warm the Hall of Fame's Firestore channel after the app has painted, so the cost lands in
 * the player's loading time rather than inside their tap. Kept small and injectable so a test can
 * drive it without a browser.
 */

export interface IdleScheduler {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  setTimeout: (cb: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
}

/** The delay used when the browser has no requestIdleCallback (Safari before 17). */
export const IDLE_FALLBACK_MS = 1200;
/** An idle callback that never fires within this window is forced through. */
export const IDLE_TIMEOUT_MS = 4000;

export function scheduleIdleOnce(task: () => void, scheduler: IdleScheduler): () => void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    try {
      task();
    } catch {
      /* a warm-up must never break the page */
    }
  };

  if (scheduler.requestIdleCallback) {
    const id = scheduler.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS });
    return () => {
      done = true;
      void id;
    };
  }

  const id = scheduler.setTimeout(run, IDLE_FALLBACK_MS);
  return () => {
    done = true;
    scheduler.clearTimeout(id);
  };
}
