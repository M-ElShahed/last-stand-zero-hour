import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadMutators() {
  const src = await readFile(new URL('../src/game/mutators.ts', import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const m = await loadMutators();

test('a run always opens on standard rules', () => {
  assert.equal(m.mutatorForWave(1).id, 'none');
  assert.equal(m.mutatorForWave(2).id, 'none');
});

test('a new mutator arrives every three waves and rotates', () => {
  assert.equal(m.mutatorForWave(3).id, 'overclock');
  assert.equal(m.mutatorForWave(5).id, 'overclock', 'the mutator holds for its window');
  assert.equal(m.mutatorForWave(6).id, 'toxic_fog');
  assert.equal(m.mutatorForWave(9).id, 'iron_wall');
  assert.equal(m.mutatorForWave(12).id, 'frenzy');
  assert.equal(m.mutatorForWave(15).id, 'overclock', 'the rotation wraps');
});

test('bosses land every fifth wave', () => {
  assert.ok(!m.isEndlessBossWave(1));
  assert.ok(!m.isEndlessBossWave(4));
  assert.ok(m.isEndlessBossWave(5));
  assert.ok(m.isEndlessBossWave(10));
});

test('endless gold grows with the wave, faster than linearly', () => {
  assert.ok(m.endlessWaveGold(1) > 0);
  assert.ok(m.endlessWaveGold(10) > m.endlessWaveGold(5) * 2);
  assert.ok(m.endlessWaveGold(20) > m.endlessWaveGold(10) * 2);
});

test('every mutator that speeds enemies up pays more gold for it', () => {
  for (const mutator of Object.values(m.MUTATORS)) {
    if (mutator.enemySpeedMult > 1) {
      assert.ok(mutator.goldMult > 1, `${mutator.id} speeds enemies up without paying for it`);
    }
  }
});
