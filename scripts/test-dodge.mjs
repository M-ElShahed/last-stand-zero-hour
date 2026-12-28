import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadDodge() {
  const src = await readFile(new URL('../src/game/dodge.ts', import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const d = await loadDodge();

test('a dodge starts only when the cooldown is clear', () => {
  const state = d.createDodgeState();
  assert.ok(d.canDodge(state));
  assert.equal(d.startDodge(state, 1), true);
  assert.equal(d.startDodge(state, 1), false, 'cannot dash twice in a row');
  d.tickDodge(state, d.DODGE_COOLDOWN_SEC + 0.01);
  assert.equal(d.startDodge(state, -1), true);
  assert.equal(state.dirX, -1);
});

test('the dash covers the promised distance and then stops', () => {
  const state = d.createDodgeState();
  d.startDodge(state, 1);
  let travelled = 0;
  const step = 1 / 60;
  for (let t = 0; t < d.DODGE_DASH_SEC; t += step) {
    travelled += d.dodgeVelocityX(state) * step;
    d.tickDodge(state, step);
  }
  assert.ok(Math.abs(travelled - d.DODGE_DISTANCE) < 0.12, `dash travelled ${travelled.toFixed(2)}u`);
  assert.equal(d.dodgeVelocityX(state), 0, 'no movement once the dash window closes');
});

test('i-frames end before the dash does', () => {
  const state = d.createDodgeState();
  d.startDodge(state, 1);
  assert.ok(d.isDodgeInvulnerable(state));
  d.tickDodge(state, d.DODGE_INVULN_SEC + 0.01);
  assert.equal(d.isDodgeInvulnerable(state), false, 'invulnerability must not outlast its window');
  assert.ok(state.activeSec > 0, 'the dash is still moving when i-frames drop');
});

test('readiness runs from 0 to 1 across the cooldown', () => {
  const state = d.createDodgeState();
  assert.equal(d.dodgeReadiness(state), 1);
  d.startDodge(state, 1);
  assert.equal(d.dodgeReadiness(state), 0);
  d.tickDodge(state, d.DODGE_COOLDOWN_SEC / 2);
  const mid = d.dodgeReadiness(state);
  assert.ok(mid > 0.3 && mid < 0.7, `half cooldown should read about 0.5, got ${mid}`);
});

test('the tuning keeps the dodge a decision, not a shield', () => {
  assert.ok(d.DODGE_INVULN_SEC < d.DODGE_DASH_SEC);
  assert.ok(d.DODGE_COOLDOWN_SEC > d.DODGE_DASH_SEC * 4);
  assert.ok(d.DODGE_DISTANCE < 2.2, 'one dash must not cross the road');
});

test('bottom-edge double-tap triggers dodge without misfiring on center steering', () => {
  const base = { width: 390, height: 844 };
  // Top/mid screen tap ignored
  assert.equal(d.detectEdgeDoubleTap(null, { ...base, x: 40, y: 300, timeMs: 100 }).dir, null);
  // Center bottom third ignored
  assert.equal(d.detectEdgeDoubleTap(null, { ...base, x: 195, y: 760, timeMs: 100 }).dir, null);

  // Quick left bottom double-tap triggers -1
  const t1 = d.detectEdgeDoubleTap(null, { ...base, x: 45, y: 760, timeMs: 100 });
  assert.equal(t1.dir, null);
  const t2 = d.detectEdgeDoubleTap(t1.nextPrev, { ...base, x: 52, y: 765, timeMs: 280 });
  assert.equal(t2.dir, -1);

  // Cross-side or slow (>250ms) double-tap ignored
  const slow = d.detectEdgeDoubleTap(t1.nextPrev, { ...base, x: 45, y: 760, timeMs: 420 });
  assert.equal(slow.dir, null);
  const cross = d.detectEdgeDoubleTap(t1.nextPrev, { ...base, x: 350, y: 760, timeMs: 200 });
  assert.equal(cross.dir, null);

  // Quick right bottom double-tap triggers +1
  const r1 = d.detectEdgeDoubleTap(null, { ...base, x: 350, y: 760, timeMs: 500 });
  const r2 = d.detectEdgeDoubleTap(r1.nextPrev, { ...base, x: 344, y: 758, timeMs: 690 });
  assert.equal(r2.dir, 1);
});
