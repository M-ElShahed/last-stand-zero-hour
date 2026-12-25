import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadTypeScript(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}
const math = await loadTypeScript('../src/games/hero-tower-math/math.ts');
const stages = await loadTypeScript('../src/games/hero-tower-math/stages.ts');

test('all arithmetic gates return safe integer squad power', () => {
  assert.equal(math.applyGate(20, { operation: 'add', value: 12 }), 32);
  assert.equal(math.applyGate(20, { operation: 'subtract', value: 30 }), 1);
  assert.equal(math.applyGate(20, { operation: 'multiply', value: 2 }), 40);
  assert.equal(math.applyGate(21, { operation: 'divide', value: 2 }), 10);
  assert.equal(math.applyGate(20, { operation: 'percent', value: 25 }), 25);
  assert.equal(math.applyGate(20, { operation: 'recruit', value: 5 }), 25);
  assert.equal(math.applyGate(20, { operation: 'shield', value: 999 }), 20);
  assert.equal(math.applyGate(Number.NaN, { operation: 'add', value: Number.POSITIVE_INFINITY }), 1);
  assert.equal(math.applyGate(999999, { operation: 'multiply', value: 999999 }), 99999);
});

test('gate previews match the operation result and always remain viable', () => {
  for (let stage = 1; stage <= 30; stage++) {
    for (let choice = 0; choice < 12; choice++) {
      const power = 10 + stage * 7 + choice * 3;
      const pair = math.makeGatePair(power, stage, choice);
      assert.equal(pair.length, 2);
      assert.ok(pair.some(gate => gate.result >= power), `stage ${stage} choice ${choice} must retain a viable forward route`);
      for (const gate of pair) {
        assert.equal(gate.result, math.applyGate(power, gate));
        assert.ok(Number.isInteger(gate.result) && gate.result >= 1 && gate.result <= 99999);
        assert.ok(gate.label.length > 0);
      }
    }
  }
});

test('campaign contains five towers and thirty ordered floors', () => {
  assert.equal(stages.TOWER_STAGES.length, 30);
  assert.deepEqual([...new Set(stages.TOWER_STAGES.map(s => s.tower))], [1, 2, 3, 4, 5]);
  for (let id = 1; id <= 30; id++) assert.equal(stages.getStage(id).id, id);
  assert.equal(stages.getStage(0).id, 1);
  assert.equal(stages.getStage(31).id, 30);
  for (const tower of [1, 2, 3, 4, 5]) {
    const floors = stages.TOWER_STAGES.filter(s => s.tower === tower);
    assert.equal(floors.length, 6);
    assert.equal(floors[5].boss.boss, true);
    assert.ok(floors.every(s => s.enemy.power > 0 && s.recommendedPower > 0));
  }
});

test('combat clearly distinguishes stronger and weaker encounters', () => {
  const enemy = { id: 'test', name: 'Guard', power: 50, hp: 50, kind: 'orc' };
  assert.equal(math.canDefeat(50, enemy), true);
  assert.equal(math.canDefeat(49, enemy), false);
  assert.equal(math.resolveCombat(80, enemy).victory, true);
  assert.equal(math.resolveCombat(20, enemy).victory, false);
});
