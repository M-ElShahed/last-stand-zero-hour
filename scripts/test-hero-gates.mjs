import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadHeroGates() {
  const src = await readFile(new URL('../src/game/heroGates.ts', import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const m = await loadHeroGates();

test('the lock stays inside the promised hit band at every stage', () => {
  for (const stage of [1, 5, 10, 15]) {
    for (const dps of [80, 200, 600, 2000]) {
      const hits = m.heroGateLockHits(stage, dps);
      assert.ok(hits >= m.HERO_GATE_LOCK_MIN_HITS, `stage ${stage} dps ${dps} lock too weak: ${hits}`);
      assert.ok(hits <= m.HERO_GATE_LOCK_MAX_HITS, `stage ${stage} dps ${dps} lock too strong: ${hits}`);
    }
  }
});

test('a stronger weapon does not make the lock free', () => {
  assert.ok(m.heroGateLockHits(10, 600) >= m.heroGateLockHits(10, 120));
  assert.ok(m.heroGateLockHits(15, 600) > m.heroGateLockHits(1, 80));
});

test('the offer never repeats a hero already deployed or being played', () => {
  const offer = m.heroGateOffer(['marcus', 'elena', 'sara'], ['elena'], 'marcus', 5, 150);
  assert.ok(offer);
  assert.equal(offer.heroId, 'sara');
  assert.ok(offer.lockHp > 0);
});

test('no offer when every unlocked hero is already on the field', () => {
  const offer = m.heroGateOffer(['marcus', 'elena'], ['elena'], 'marcus', 5, 150);
  assert.equal(offer, null, 'a full roster must fall back to another reward, not a duplicate');
});

test('a lock breaks on the hit that empties it and not before', () => {
  const first = m.applyLockDamage(30, 10);
  assert.equal(first.remaining, 20);
  assert.equal(first.broken, false);
  const last = m.applyLockDamage(10, 10);
  assert.equal(last.remaining, 0);
  assert.equal(last.broken, true);
  const over = m.applyLockDamage(5, 50);
  assert.equal(over.remaining, 0);
  assert.equal(over.broken, true);
  const already = m.applyLockDamage(0, 10);
  assert.equal(already.broken, false, 'an already broken lock must not report a second break');
});
