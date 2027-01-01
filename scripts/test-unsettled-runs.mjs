import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod } = await loadTsGraph('../src/platform/unsettledRuns.ts');
const { createUnsettledRuns, applyUnsettled } = mod;
const screen = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

// A run's gains as the game applies them: gold and stars add, highest stage only ever climbs.
const runGain = (gold, stage) => (profile) => ({
  ...profile,
  gold: profile.gold + gold,
  highestStage: Math.max(profile.highestStage, stage),
});

test('two runs finished while the account read failed are both counted when it answers', () => {
  // The scenario Zaki asked for, at code level: run, read failing; run again, read still failing;
  // the read answers. Both runs have to be in the profile, not just the last one.
  const queue = createUnsettledRuns();
  queue.push(runGain(100, 3));
  queue.push(runGain(250, 5));
  assert.equal(queue.size(), 2, 'both runs are waiting');

  const loaded = { gold: 10, highestStage: 1 };
  const settled = applyUnsettled(queue.take(), loaded);

  assert.equal(settled.gold, 360, 'both runs paid, on top of what the account already had');
  assert.equal(settled.highestStage, 5);
  assert.equal(loaded.gold, 10, 'the profile the read returned is not mutated in place');
});

test('taking the queue empties it, so a second read cannot pay the same runs twice', () => {
  const queue = createUnsettledRuns();
  queue.push(runGain(100, 3));
  const first = applyUnsettled(queue.take(), { gold: 0, highestStage: 1 });
  const second = applyUnsettled(queue.take(), { gold: 0, highestStage: 1 });

  assert.equal(first.gold, 100);
  assert.equal(second.gold, 0, 'gold was paid once');
  assert.equal(queue.size(), 0);
});

test('runs are applied in the order they finished', () => {
  const queue = createUnsettledRuns();
  const order = [];
  queue.push((p) => (order.push('first'), { ...p, gold: p.gold + 1 }));
  queue.push((p) => (order.push('second'), { ...p, gold: p.gold + 1 }));
  applyUnsettled(queue.take(), { gold: 0 });
  assert.deepEqual(order, ['first', 'second']);
});

test('clearing drops what was queued, for a different account signing in', () => {
  const queue = createUnsettledRuns();
  queue.push(runGain(100, 3));
  queue.clear();
  assert.equal(queue.size(), 0);
  assert.equal(applyUnsettled(queue.take(), { gold: 0 }).gold, 0);
});

test('the screen queues while the account has not answered and drains it through the tested helper', () => {
  assert.match(
    screen,
    /if \(auth\.currentUser && !accountReadRef\.current\) \{\s*unsettledRunsRef\.current\.push\(settle\);/,
    'a run that finishes before the read answers has to be queued, not written'
  );
  assert.match(screen, /const unsettled = unsettledRunsRef\.current\.take\(\);/, 'and taken once, on the answer');
  assert.match(screen, /applyUnsettled\(unsettled, loaded\)/, 'the account path applies the queued runs');
  assert.match(screen, /applyUnsettled\(unsettled, unfinished\)/, 'so does the half-finished first save');
  assert.ok(
    !/unsettled\.reduce\(/.test(screen),
    'the queue semantics live in the tested module, not in the screen'
  );
});
