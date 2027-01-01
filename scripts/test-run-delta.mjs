import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod } = await loadTsGraph('../src/platform/runDelta.ts');
const { runDeltaFrom, applyRunDelta } = mod;

const profile = (over = {}) => ({
  gold: 500,
  totalKills: 100,
  battlePassXp: 200,
  highestStage: 4,
  totalStars: 9,
  stageStars: { '4': 2 },
  endlessBestWave: 3,
  bestSquadReached: 2,
  discoveredZombies: ['runner'],
  ...over,
});

const run = (over = {}) => ({
  goldEarned: 120,
  kills: 30,
  bpXpEarned: 40,
  stageNumber: 5,
  starsEarned: 3,
  waveReached: 4,
  bestSquad: 3,
  ...over,
});

test('a run finished before the account answered is added to the confirmed profile', () => {
  // The mutation this catches: dropping the run when the save is refused, so the player is told it
  // will sync and then loses the gold and the stars.
  const delta = runDeltaFrom(run(), { intelGold: 10, dailyGold: 5, discoveredZombies: ['spitter'] });
  const settled = applyRunDelta(profile(), delta);
  assert.equal(settled.gold, 500 + 120 + 10 + 5);
  assert.equal(settled.totalKills, 130);
  assert.equal(settled.battlePassXp, 240);
  assert.equal(settled.highestStage, 5);
  assert.equal(settled.stageStars['5'], 3);
  assert.equal(settled.bestSquadReached, 3);
  assert.deepEqual([...settled.discoveredZombies].sort(), ['runner', 'spitter']);
});

test('the delta applies on top of the account, not on top of the device copy', () => {
  const delta = runDeltaFrom(run());
  const accountProfile = profile({ gold: 9000, totalKills: 5000, highestStage: 12 });
  const settled = applyRunDelta(accountProfile, delta);
  assert.equal(settled.gold, 9120, 'the account balance is the base');
  assert.equal(settled.totalKills, 5030);
  assert.equal(settled.highestStage, 12, 'a lower run does not pull progress back');
});

test('a worse run never lowers stars already earned on that stage', () => {
  const settled = applyRunDelta(profile({ stageStars: { '5': 3 } }), runDeltaFrom(run({ starsEarned: 1 })));
  assert.equal(settled.stageStars['5'], 3);
});

test('several queued runs all land', () => {
  const deltas = [runDeltaFrom(run()), runDeltaFrom(run({ goldEarned: 60, kills: 10 }))];
  const settled = deltas.reduce((acc, d) => applyRunDelta(acc, d), profile());
  assert.equal(settled.gold, 500 + 120 + 60);
  assert.equal(settled.totalKills, 140);
});
