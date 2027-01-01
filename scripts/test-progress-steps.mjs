import test from 'node:test';
import assert from 'node:assert/strict';
import { readSource } from './lib-repo-source.mjs';

const { LEADERBOARD_STEP, PROFILE_STEP, progressSteps, unfinishedFirstSave } = await import('../src/platform/progressSteps.ts');
const rules = await readSource('firestore.rules');
const strong = { highestStage: 15, totalStars: 55, totalKills: 120000, endlessBestWave: 180 };
const keys = Object.keys(strong);

const allowed = (prev, next, step) =>
  prev
    ? keys.every((k) => next[k] >= prev[k] && next[k] <= prev[k] + step[k])
    : next.highestStage <= 5 && next.totalStars <= 25 && next.totalKills <= 50000 && next.endlessBestWave <= 50;

test('a player who got far before signing in reaches the board, one accepted write at a time', () => {
  for (const step of [LEADERBOARD_STEP, PROFILE_STEP]) {
    for (const stored of [null, { highestStage: 4, totalStars: 9, totalKills: 316, endlessBestWave: 0 }]) {
      assert.ok(!allowed(stored, strong, step), 'the single write that shipped is refused');
      let prev = stored;
      for (const next of progressSteps(stored, strong, step)) {
        assert.ok(allowed(prev, next, step), JSON.stringify([prev, next]));
        prev = next;
      }
      assert.deepEqual(prev, strong);
    }
  }
});

test('an ordinary run is still one write', () => {
  const stored = { highestStage: 4, totalStars: 9, totalKills: 316, endlessBestWave: 0 };
  assert.equal(progressSteps(stored, { ...stored, highestStage: 5, totalStars: 12, totalKills: 400 }, LEADERBOARD_STEP).length, 1);
  assert.equal(progressSteps(stored, stored, LEADERBOARD_STEP).length, 1);
});

test('the steps are the ones firestore.rules allows', () => {
  assert.match(rules, /highestStage <= 5\s*&& data\.totalStars <= maxInitialStars\s*&& data\.totalKills <= 50000\s*&& data\.endlessBestWave <= 50;/);
  assert.match(rules, /isValidCombatStatsUpdate\(next, prev, 5, 15\)/, 'profile');
  const board = rules.slice(rules.indexOf('match /leaderboard/'));
  assert.match(board, /isValidCombatStatsUpdate\(request\.resource\.data, resource\.data, 3, 15\)/, 'board');
});

test('a first save cut off half way is finished from where it stopped', () => {
  const [half] = progressSteps(null, strong, PROFILE_STEP);
  assert.equal(unfinishedFirstSave(half, strong), strong);
  assert.deepEqual(progressSteps(half, strong, PROFILE_STEP).at(-1), strong);
  assert.equal(unfinishedFirstSave(strong, strong), null, 'done');
  assert.equal(unfinishedFirstSave(half, null), null, 'nothing was kept');
  assert.equal(unfinishedFirstSave({ ...half, totalKills: strong.totalKills + 1 }, strong), null, 'played elsewhere since');
});

test('the kept copy goes only after the last step', async () => {
  const game = await readSource('src/games/last-stand/LastStandGame.tsx');
  const body = game.slice(game.indexOf('const saveFirst ='), game.indexOf('const unsubProfile ='));
  const at = (text) => {
    assert.ok(body.includes(text), text);
    return body.indexOf(text);
  };
  assert.ok(at('setItem(firstSaveKey') < at('await savePlayerProfile('));
  assert.ok(at('await savePlayerProfile(') < at('removeItem(firstSaveKey)'));
  assert.ok(at('await savePlayerProfile(') < at('removeItem(GUEST_KEY)'));
});

test('a claim right after signing in keeps the creation date the first save wrote', async () => {
  assert.match(rules, /request\.resource\.data\.createdAt == resource\.data\.createdAt/, 'the rules refuse a changed date');
  const game = await readSource('src/games/last-stand/LastStandGame.tsx');
  const body = game.slice(game.indexOf('const saveFirst ='), game.indexOf('const unsubProfile ='));
  const dated = body.indexOf('createdAt: from?.createdAt ?? progressToSave.createdAt ?? new Date().toISOString()');
  assert.ok(dated > 0 && dated < body.indexOf('setProfile(seed)'), 'the lobby holds the same date the account does');
});
