import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadStarRating() {
  const src = await readFile(new URL('../src/game/starRating.ts', import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const sr = await loadStarRating();

test('defeat always awards 0 stars regardless of kills or hp', () => {
  assert.equal(sr.calculateStageStars({ victory: false, hpRatio: 0.9, kills: 50, enemiesSpawned: 50 }), 0);
});

test('victory with full HP still caps stars when kill ratio is low', () => {
  assert.equal(sr.calculateStageStars({ victory: true, hpRatio: 1, kills: 15, enemiesSpawned: 50 }), 1);
  assert.equal(sr.calculateStageStars({ victory: true, hpRatio: 1, kills: 26, enemiesSpawned: 50 }), 2);
});

test('stages progress smoothly from 1 to 5 stars across kill ratio and HP thresholds', () => {
  assert.equal(sr.calculateStageStars({ victory: true, hpRatio: 0.35, kills: 35, enemiesSpawned: 50 }), 3);
  assert.equal(sr.calculateStageStars({ victory: true, hpRatio: 0.6, kills: 42, enemiesSpawned: 50 }), 4);
  assert.equal(sr.calculateStageStars({ victory: true, hpRatio: 0.8, kills: 47, enemiesSpawned: 50 }), 5);
});

test('low HP prevents high star tiers even with high kills', () => {
  assert.equal(sr.calculateStageStars({ victory: true, hpRatio: 0.2, kills: 50, enemiesSpawned: 50 }), 2);
  assert.equal(sr.calculateStageStars({ victory: true, hpRatio: 0.45, kills: 50, enemiesSpawned: 50 }), 3);
});

test('next stage unlocks only when earning at least 3 out of 5 stars', () => {
  assert.equal(sr.doesClearUnlockNextStage(0), false);
  assert.equal(sr.doesClearUnlockNextStage(1), false);
  assert.equal(sr.doesClearUnlockNextStage(2), false);
  assert.equal(sr.doesClearUnlockNextStage(3), true);
  assert.equal(sr.doesClearUnlockNextStage(5), true);
});
