import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

/**
 * The Hub promises gold on the daily card. This suite pins the promise: what a claim pays,
 * where the gold lands for a guest, and that a broken save cannot swallow it.
 */

async function transpileToUrl(relPath) {
  const src = await readFile(new URL(relPath, import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return `data:text/javascript;base64,${Buffer.from(out).toString('base64')}`;
}

// platformData imports the balance constants, so that specifier has to resolve to a data URL
// too; a bare relative import cannot be followed from a data: module.
const balanceUrl = await transpileToUrl('../src/shared/data/balanceConfig.ts');
const platformSrc = (await readFile(new URL('../src/shared/data/platformData.ts', import.meta.url), 'utf8')).replace(
  /from '\.\/balanceConfig'/,
  `from '${balanceUrl}'`
);
const platformUrl = `data:text/javascript;base64,${Buffer.from(
  ts.transpileModule(platformSrc, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText
).toString('base64')}`;
const rewardSrc = (await readFile(new URL('../src/platform/dailyReward.ts', import.meta.url), 'utf8')).replace(
  "from '../shared/data/platformData'",
  `from '${platformUrl}'`
);
const rewardUrl = `data:text/javascript;base64,${Buffer.from(
  ts.transpileModule(rewardSrc, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText
).toString('base64')}`;
const daily = await import(rewardUrl);
const platform = await import(platformUrl);

test('a claim pays the day it says it will, and the XP matches the card', () => {
  for (let streak = 0; streak < 14; streak += 1) {
    const plan = daily.planDailyClaim(streak, 0);
    assert.equal(plan.nextDay, (streak % 7) + 1);
    assert.equal(plan.reward.day, plan.nextDay);
    assert.equal(plan.xpGain, plan.reward.bpXp + Math.round(plan.reward.gold / 2));
    assert.equal(plan.nextXp, plan.xpGain);
  }
});

test('the gold half is the card figure, not a fraction of it', () => {
  // The old claim converted gold into a little XP and credited no gold at all.
  for (const reward of platform.DAILY_STREAK_REWARDS) {
    const plan = daily.planDailyClaim(reward.day - 1, 0);
    assert.equal(plan.reward.gold, reward.gold);
    assert.ok(plan.reward.gold > 0);
  }
});

test('guest gold lands in the save Last Stand reads', () => {
  const credited = daily.creditGuestGold(null, 120);
  const parsed = JSON.parse(credited.raw);
  assert.equal(parsed.gold, 120);
  assert.equal(credited.balance, 120);

  const toppedUp = daily.creditGuestGold(JSON.stringify({ gold: 400, highestStage: 3 }), 180);
  const next = JSON.parse(toppedUp.raw);
  assert.equal(next.gold, 580);
  assert.equal(next.highestStage, 3, 'crediting gold must not drop the rest of the save');
  assert.equal(toppedUp.balance, 580);
});

test('a corrupt or hostile guest save still gets the credit', () => {
  const corrupt = daily.creditGuestGold('{not json', 120);
  assert.equal(JSON.parse(corrupt.raw).gold, 120);
  const negative = daily.creditGuestGold(JSON.stringify({ gold: -50 }), 120);
  assert.equal(JSON.parse(negative.raw).gold, 120);
  const nonsense = daily.creditGuestGold(JSON.stringify({ gold: 'lots' }), 120);
  assert.equal(JSON.parse(nonsense.raw).gold, 120);
});

test('the balance stops at the ceiling instead of writing a value the rules reject', () => {
  const capped = daily.creditGuestGold(JSON.stringify({ gold: daily.MAX_PROFILE_GOLD - 10 }), 120);
  assert.equal(capped.balance, daily.MAX_PROFILE_GOLD);
});

test('a zero or negative credit changes nothing', () => {
  const base = JSON.stringify({ gold: 300 });
  assert.equal(daily.creditGuestGold(base, 0).balance, 300);
  assert.equal(daily.creditGuestGold(base, -50).balance, 300);
});
