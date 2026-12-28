import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadModule(path, replacements = []) {
  let src = await readFile(new URL(path, import.meta.url), 'utf8');
  for (const [from, to] of replacements) src = src.split(from).join(to);
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const starRatingSrc = await readFile(new URL('../src/game/starRating.ts', import.meta.url), 'utf8');
const starRatingUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(starRatingSrc, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText).toString('base64')}`;
const access = await loadModule('../src/game/stageAccess.ts', [
  ["from './starRating'", `from '${starRatingUrl}'`],
]);
const rating = await import(starRatingUrl);

test('one star in Alexandria must not unlock Khartoum', () => {
  // The exact case he hit: a one-star clear of stage 2 and stage 3 showing as open.
  const oneStar = 1;
  assert.equal(access.isCityLiberated(oneStar), false, 'one star is not a liberation');
  assert.equal(access.isCityLiberated(rating.REQUIRED_UNLOCK_STARS), true);
  assert.equal(access.isCityLiberated(2), false, 'two stars is still under the unlock threshold');
  assert.equal(access.isCityLiberated(3), true);
  assert.equal(access.isCityLiberated(5), true);
});

test('a direct launch of a locked stage is refused', () => {
  // A player whose highest stage is 2 must not be able to start 3 by any path.
  assert.equal(access.canLaunchStage(3, 2), false);
  assert.equal(access.canLaunchStage(2, 2), true);
  assert.equal(access.canLaunchStage(1, 2), true);
  assert.equal(access.canLaunchStage(15, 2), false);
});

test('the launch guard is in one place, and every path goes through it', async () => {
  const game = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');
  const guards = [...game.matchAll(/canLaunchStage\(/g)].length;
  assert.equal(guards, 1, 'the guard must exist once, not once per caller');
  const startMission = game.slice(game.indexOf('const startMission ='), game.indexOf('const startMission =') + 900);
  assert.ok(startMission.includes('canLaunchStage('), 'the guard belongs inside startMission');
  // Every launch path must call startMission rather than the engine directly.
  assert.equal(/engineRef\.current\?\.startRun\(/.test(game), true);
  const startRunCalls = [...game.matchAll(/engineRef\.current\?\.startRun\(/g)].length;
  assert.equal(startRunCalls, 1, 'startRun must only be reachable through startMission');
});

test('the map button follows the same rule as the launch guard', async () => {
  const map = await readFile(new URL('../src/shared/map/WorldMap.tsx', import.meta.url), 'utf8');
  assert.ok(map.includes('highestStage'), 'the map must receive highestStage');
  assert.ok(
    /selectedStageNumber > highestStage/.test(map),
    'the map must disable on the same comparison the guard uses'
  );
  assert.equal(
    /disabled=\{selectedStatus === 'locked'\}/.test(map),
    false,
    'the button must not be disabled by map status alone, or map and launcher disagree'
  );
  assert.ok(
    /\{selectedStars > 0 && \(/.test(map),
    'stars must show for any cleared city, not only a liberated one'
  );
});

test('the Africa map reads liberation from the threshold, not from "touched"', async () => {
  const progress = await readFile(new URL('../src/shared/map/worldProgress.ts', import.meta.url), 'utf8');
  assert.ok(progress.includes('isCityLiberated('), 'the map must ask the shared rule');
  assert.equal(/stars\s*>\s*0/.test(progress), false, 'a bare "stars > 0" is the bug that was reported');
  assert.ok(progress.includes('clampStars('), 'stars must clamp at the real maximum, not at 3');
  assert.equal(/Math\.min\(3,/.test(progress), false, 'the old clamp lost the 4th and 5th star');
});
