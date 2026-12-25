import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/game/tacticalDirector.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('tactical profile stays bounded and increases with stage pressure', () => {
  const base = { wave: 1, elapsedSec: 20, durationSec: 60, hpRatio: 1, squadCount: 1, weaponDps: 75, killsPerMinute: 12, activeEnemies: 0, hardcore: false };
  const early = mod.calculateTacticalProfile({ ...base, stage: 1 });
  const late = mod.calculateTacticalProfile({ ...base, stage: 15 });
  assert.ok(early.pressure >= 0.08 && early.pressure <= 1);
  assert.ok(late.pressure > early.pressure);
  assert.ok(late.spawnInterval < early.spawnInterval);
  assert.ok(late.maxAlive >= early.maxAlive);
});

test('strong performance nudges pressure upward while low health eases pacing', () => {
  const base = { stage: 8, wave: 4, elapsedSec: 30, durationSec: 60, hpRatio: 0.8, squadCount: 1, weaponDps: 80, killsPerMinute: 14, activeEnemies: 4, hardcore: false };
  const strong = mod.calculateTacticalProfile({ ...base, squadCount: 4, weaponDps: 300, killsPerMinute: 48 });
  const weak = mod.calculateTacticalProfile({ ...base, hpRatio: 0.2 });
  assert.ok(strong.pressure > weak.pressure);
});

test('enemy composition introduces counters in later stages', () => {
  assert.equal(mod.chooseTacticalEnemy(1, 1, 0.99), 'runner');
  assert.equal(mod.chooseTacticalEnemy(5, 1, 0.96), 'brute');
  assert.equal(mod.chooseTacticalEnemy(4, 1, 0.9), 'shielder');
  assert.equal(mod.chooseTacticalEnemy(3, 1, 0.7), 'charger');
});

test('crowd separation stays within road bounds and moves overlapping enemies apart', () => {
  const moved = mod.separateCrowd(0, -10, [{ x: 0.1, z: -10 }], 1.1, 3.45);
  assert.ok(moved < 0);
  assert.ok(Math.abs(moved) <= 3.45);
  assert.equal(mod.separateCrowd(3.4, 0, [{ x: 3.3, z: 0 }], 1.1, 3.45) <= 3.45, true);
});
