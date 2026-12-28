import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadCities() {
  const src = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const mod = await loadCities();

test('Africa cities 1-5 have strictly non-decreasing difficulty and exact gold schedule', () => {
  // The campaign grew to fifteen cities; the Africa five keep their exact schedule.
  assert.equal(mod.CITIES.length, 15);
  const expectedGold = [87, 140, 210, 300, 450];
  const africa = mod.CITIES.slice(0, 5);
  for (let i = 0; i < africa.length; i++) {
    const c = africa[i];
    assert.equal(c.stage, i + 1);
    assert.equal(mod.getCityForStage(c.stage).id, c.id);
    assert.equal(mod.findCityForCampaignStage(c.stage)?.id, c.id);
    assert.equal(c.goldReward, expectedGold[i]);
    assert.ok(c.targetAttemptsMin >= 1 && c.targetAttemptsMax > c.targetAttemptsMin);
    assert.ok(Math.abs(c.gateChance + c.barrelChance + c.crateChance - 1) < 1e-9);
    if (i > 0) {
      const prev = africa[i - 1];
      assert.ok(c.durationSec >= prev.durationSec);
      assert.ok(c.zombieCount >= prev.zombieCount);
      assert.ok(c.hpScale >= prev.hpScale);
      assert.ok(c.speedScale >= prev.speedScale);
    }
  }
  // Stage 6 continues the same continent: chapter 1 runs all fifteen stages in Africa.
  assert.equal(mod.findCityForCampaignStage(6)?.id, mod.REGION_CITY_IDS.africa[5]);
});
