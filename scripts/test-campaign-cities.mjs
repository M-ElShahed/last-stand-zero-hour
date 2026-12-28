import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadTs(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const cities = await loadTs('../src/game/cities.ts');

test('the campaign is fifteen cities, one per stage, with no gaps', () => {
  assert.equal(cities.CITIES.length, 15);
  const stages = cities.CITIES.map((c) => c.stage).sort((a, b) => a - b);
  assert.deepEqual(stages, Array.from({ length: 15 }, (_, i) => i + 1));
  for (let stage = 1; stage <= 15; stage += 1) {
    const city = cities.findCityForCampaignStage(stage);
    assert.ok(city, `stage ${stage} must resolve to a city`);
    assert.equal(city.stage, stage);
  }
});

test('chapter one is one continent of fifteen, and the boss stages still close a sector', () => {
  // The owner's decision (chapter 1 is Africa 1-15; the Middle East and Europe move to
  // chapters 2 and 3) means there is a single region now, holding every stage.
  assert.deepEqual(Object.keys(cities.REGION_CITY_IDS), ['africa']);
  assert.equal(cities.REGION_CITY_IDS.africa.length, 15);
  for (let stage = 1; stage <= 15; stage += 1) {
    assert.equal(cities.regionForStage(stage), 'africa', `stage ${stage} is still chapter one`);
  }
  for (const stage of [5, 10, 15]) {
    const city = cities.findCityForCampaignStage(stage);
    assert.equal(city.boss, 'liberation', `stage ${stage} closes a sector`);
  }
});

test('difficulty and rewards climb with the stage', () => {
  const ordered = [...cities.CITIES].sort((a, b) => a.stage - b.stage);
  for (let i = 1; i < ordered.length; i += 1) {
    assert.ok(ordered[i].hpScale >= ordered[i - 1].hpScale, `hpScale must not fall at stage ${ordered[i].stage}`);
    assert.ok(ordered[i].goldReward > ordered[i - 1].goldReward, `gold must climb at stage ${ordered[i].stage}`);
    assert.ok(ordered[i].zombieCount >= ordered[i - 1].zombieCount, `count must not fall at stage ${ordered[i].stage}`);
  }
});

test('every city has distinct display text and a valid palette', () => {
  const ids = new Set(cities.CITIES.map((c) => c.id));
  assert.equal(ids.size, 15, 'city ids must be unique');
  const names = new Set(cities.CITIES.map((c) => c.nameEn));
  assert.equal(names.size, 15, 'city names must be unique');
  for (const city of cities.CITIES) {
    assert.ok(city.nameAr.length > 0 && city.shortAr.length > 0);
    assert.ok(city.roadTint.startsWith('#'), `${city.id} roadTint must be a hex colour`);
    assert.ok(city.skyHex >= 0 && city.skyHex <= 0xffffff);
    assert.ok(city.fogHex >= 0 && city.fogHex <= 0xffffff);
  }
});

test('encounter probabilities sum to one and gates get rarer as the campaign advances', () => {
  const ordered = [...cities.CITIES].sort((a, b) => a.stage - b.stage);
  for (const city of ordered) {
    const sum = city.gateChance + city.barrelChance + city.crateChance;
    assert.ok(Math.abs(sum - 1) < 1e-9, `${city.id} encounter chances must sum to 1, got ${sum}`);
    assert.ok(city.eventIntervalMax > city.eventIntervalMin, `${city.id} event window must be positive`);
  }
  for (let i = 1; i < ordered.length; i += 1) {
    assert.ok(
      ordered[i].gateChance <= ordered[i - 1].gateChance,
      `gate chance must not rise at stage ${ordered[i].stage}`
    );
  }
});
