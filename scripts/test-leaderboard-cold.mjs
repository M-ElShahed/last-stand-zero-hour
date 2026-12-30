import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const snap = await import('../src/shared/leaderboardSnapshot.ts');
const idle = await import('../src/shared/idle.ts');
const firebaseSrc = await readFile(new URL('../src/firebase.ts', import.meta.url), 'utf8');
const mainSrc = await readFile(new URL('../src/main.tsx', import.meta.url), 'utf8');
const modalSrc = await readFile(new URL('../src/components/LeaderboardModal.tsx', import.meta.url), 'utf8');

test('a saved board is drawn before the network answers, and it knows its age', () => {
  snap.clearLeaderboardSnapshots();
  const rows = [{ uid: 'a', name: 'A', endlessBestWave: 12 }];
  snap.writeLeaderboardSnapshot('endlessBestWave', rows, 1_000);
  const read = snap.readLeaderboardSnapshot('endlessBestWave', 2_000);
  assert.ok(read, 'a fresh snapshot must be returned');
  assert.deepEqual(read.rows, rows);
  assert.equal(read.savedAt, 1_000, 'the panel needs the age to avoid presenting it as current');
  assert.equal(snap.readLeaderboardSnapshot('totalStars', 2_000), null, 'keys do not leak into each other');
});

test('a stale or corrupt snapshot is not shown as the board', () => {
  snap.clearLeaderboardSnapshots();
  snap.writeLeaderboardSnapshot('endlessBestWave', [{ uid: 'a' }], 0);
  assert.equal(snap.readLeaderboardSnapshot('endlessBestWave', snap.SNAPSHOT_MAX_AGE_MS + 1), null, 'expired');
  store.set('ls-leaderboard-snapshot-v1', '{not json');
  assert.equal(snap.readLeaderboardSnapshot('endlessBestWave'), null, 'corrupt storage must not throw');
  snap.clearLeaderboardSnapshots();
});

test('a snapshot keeps the top twenty and nothing more', () => {
  snap.clearLeaderboardSnapshots();
  snap.writeLeaderboardSnapshot('totalStars', Array.from({ length: 40 }, (_, i) => ({ uid: `u${i}` })), 5);
  const read = snap.readLeaderboardSnapshot('totalStars', 6);
  assert.equal(read.rows.length, 20);
});

test('the warm-up runs once, on idle, and never breaks the page', () => {
  let calls = 0;
  let idleCb = null;
  const cancel = idle.scheduleIdleOnce(() => { calls += 1; }, {
    requestIdleCallback: (cb) => { idleCb = cb; return 1; },
    setTimeout: () => 2,
    clearTimeout: () => {},
  });
  assert.equal(calls, 0, 'the warm-up must not run inside the render');
  idleCb();
  idleCb();
  assert.equal(calls, 1, 'a second idle callback must not warm twice');
  cancel();

  // No requestIdleCallback: a timeout, not a synchronous call.
  let scheduled = null;
  let ran = 0;
  idle.scheduleIdleOnce(() => { ran += 1; }, {
    setTimeout: (cb, ms) => { scheduled = { cb, ms }; return 3; },
    clearTimeout: () => {},
  });
  assert.equal(ran, 0);
  assert.equal(scheduled.ms, idle.IDLE_FALLBACK_MS);
  scheduled.cb();
  assert.equal(ran, 1);

  // A throwing warm-up is swallowed: it is an optimisation, not a feature.
  idle.scheduleIdleOnce(() => { throw new Error('boom'); }, {
    requestIdleCallback: (cb) => { cb(); return 1; },
    setTimeout: () => 4,
    clearTimeout: () => {},
  });
});

test('the app warms the leaderboard after paint, through the same read the panel makes', () => {
  assert.match(mainSrc, /scheduleIdleOnce\(\(\) => \{\s*void prewarmLeaderboard\(\);/, 'main must schedule the warm-up');
  assert.match(firebaseSrc, /export function prewarmLeaderboard\(\): Promise<void>/, 'the warm-up must live beside the read');
  assert.match(firebaseSrc, /if \(leaderboardPrewarm\) return leaderboardPrewarm;/, 'one warm-up per session');
  const prewarmStart = firebaseSrc.indexOf('export function prewarmLeaderboard');
  const prewarmBody = firebaseSrc.slice(prewarmStart, firebaseSrc.indexOf('\n}\n', prewarmStart));
  assert.match(
    prewarmBody,
    /fetchLeaderboard\('endlessBestWave'\)[\s\S]{0,120}fetchLeaderboard\('totalStars'\)/,
    'the warm-up must call fetchLeaderboard, so the tap joins its in-flight read through the read cache'
  );
  assert.doesNotMatch(prewarmBody, /getDocs\(/, 'a private read path would not be shared with the panel');
  assert.match(firebaseSrc, /writeLeaderboardSnapshot\(sortBy, rows\)/, 'a successful read must leave a snapshot behind');
});

test('the panel paints the snapshot instead of an empty loading line', () => {
  assert.match(modalSrc, /const initialSnapshot = [\s\S]{0,120}getLeaderboardSnapshot\(/, 'state must be seeded from the snapshot');
  assert.match(modalSrc, /const \[loading, setLoading\] = useState\(!initialSnapshot\)/, 'no loading state when there are rows to draw');
  assert.match(modalSrc, /\{loading && rows\.length === 0 \? \(/, 'the loading line must not cover rows we already have');
});
