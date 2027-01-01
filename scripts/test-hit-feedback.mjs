import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';
import { readSource } from './lib-repo-source.mjs';

const { mod } = await loadTsGraph('../src/game/hitFeedback.ts');
const { killFeedbackFor, allowedKick, weakestUltimateShake, KILL_FEEDBACK, BOSS_KILL_FEEDBACK, DAMAGE_POP, popScaleAt } = mod;
const { mod: vfx } = await loadTsGraph('../src/game/ultimateVfx.ts');
const { ULTIMATE_VFX } = vfx;

test('a kill never shakes as hard as the weakest ultimate', () => {
  const weakest = weakestUltimateShake(ULTIMATE_VFX);
  assert.ok(weakest > 0, 'there has to be an ultimate to compare against');
  for (const type of ['walker', 'runner', 'brute', 'boss']) {
    const { kick } = killFeedbackFor(type);
    const applied = allowedKick(kick, weakest);
    assert.ok(applied < weakest, `${type}: a kill at ${applied} against the weakest ultimate at ${weakest}`);
  }
});

test('the clamp holds even if someone asks for a huge kick', () => {
  const weakest = weakestUltimateShake(ULTIMATE_VFX);
  assert.ok(allowedKick(99, weakest) < weakest);
  assert.equal(allowedKick(0.01, weakest), 0.01, 'a small kick is left alone');
  assert.equal(allowedKick(0.05, 0), 0.05, 'no table, no clamp');
});

test('a boss kill lands harder than an ordinary one, and neither is a jolt', () => {
  assert.ok(BOSS_KILL_FEEDBACK.kick > KILL_FEEDBACK.kick);
  assert.ok(KILL_FEEDBACK.kick <= 0.06, `an ordinary kill at ${KILL_FEEDBACK.kick} is a flinch`);
});

test('the stall numbers are the ones the game already used, unchanged', () => {
  // This module deliberately does not retune the stall: the boss's 0.085 s is over the owner's 60 ms
  // ceiling and that is his call, not a quiet change in a look pass.
  assert.equal(KILL_FEEDBACK.stall, 0.042);
  assert.equal(BOSS_KILL_FEEDBACK.stall, 0.085);
});

test('the engine applies the clamped kick and keeps its existing stall', async () => {
  const engine = await readSource('src/game/GameEngine.ts');
  assert.match(engine, /const feedback = killFeedbackFor\(z\.type === 'boss' \? 'boss' : z\.type\);/, 'the kill site asks the module');
  assert.match(engine, /this\.vfxHitStop\.trigger\(feedback\.stall, 0\.08\);/, 'and still triggers the stall it had');
  assert.match(
    engine,
    /const kick = allowedKick\(feedback\.kick, weakestUltimateShake\(ULTIMATE_VFX\)\);\s*this\.shakeIntensity = Math\.max\(this\.shakeIntensity, kick\);/,
    'the kick is clamped against the real ultimate table, not a copied number'
  );
});

test('the damage number grows into its size fast and never overshoots', () => {
  assert.equal(popScaleAt(0), DAMAGE_POP.from, 'it starts small');
  assert.equal(popScaleAt(DAMAGE_POP.ms), 1, 'and lands exactly on full size');
  assert.equal(popScaleAt(DAMAGE_POP.ms + 500), 1, 'then holds - no bounce, no shrink');
  assert.equal(popScaleAt(-5), DAMAGE_POP.from);
  let previous = 0;
  for (let ms = 0; ms <= DAMAGE_POP.ms; ms += 1) {
    const value = popScaleAt(ms);
    assert.ok(value >= previous - 1e-9, `the scale must not go backwards at ${ms}ms`);
    assert.ok(value <= 1 + 1e-9, `it must never pass full size: ${value} at ${ms}ms`);
    previous = value;
  }
  assert.ok(DAMAGE_POP.ms >= 80 && DAMAGE_POP.ms <= 120, `the pop takes ${DAMAGE_POP.ms}ms, inside 80-120`);
});

test('the keyframes draw the same curve as the function', async () => {
  const css = await readSource('src/styles.css');
  const block = css.slice(css.indexOf('@keyframes floatUp'), css.indexOf('@keyframes floatUp') + 500);
  const scales = [...block.matchAll(/scale\(([\d.]+)\)/g)].map((m) => Number(m[1]));
  assert.ok(scales.length >= 3, 'the flight has its scale stops');
  assert.equal(Math.min(...scales), DAMAGE_POP.from, 'it starts at the same size the function starts at');
  assert.ok(Math.max(...scales) <= 1 + 1e-9, `no overshoot past full size in the CSS either: ${Math.max(...scales)}`);
  assert.ok(/14% \{[^}]*scale\(1\)/.test(block), 'and it reaches full size at the same point in the flight');
});
