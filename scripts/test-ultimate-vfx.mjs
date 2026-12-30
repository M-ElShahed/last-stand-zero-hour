import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: ultimates } = await loadTsGraph('../src/game/ultimates.ts');
const { mod: vfx } = await loadTsGraph('../src/game/ultimateVfx.ts');
const { mod: graphics } = await loadTsGraph('../src/platform/graphicsSettings.ts');
const { ULTIMATE_VFX, ultimateBurstPlan } = vfx;
const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
const vfxSource = await readFile(new URL('../src/shared/three/vfx.ts', import.meta.url), 'utf8');

const HEROES = Object.keys(ultimates.HERO_ULTIMATES);

test('every hero that has an ultimate has a look for it', () => {
  for (const heroId of HEROES) {
    const spec = ULTIMATE_VFX[heroId];
    assert.ok(spec, `${heroId} has an ultimate and no VFX spec`);
    assert.equal(spec.heroId, heroId);
    assert.ok(spec.bursts >= 1, `${heroId} needs at least one burst`);
    assert.ok(spec.burstParticles >= 1);
    assert.ok(spec.ringRadius > 0);
    assert.match(spec.labelColor, /^#[0-9a-f]{6}$/i);
  }
});

test('every burst kind is one the particle pool can actually draw', () => {
  const union = vfxSource.match(/export type ParticleKind =([^;]+);/);
  assert.ok(union, 'the pool has to declare its particle kinds');
  const available = new Set(union[1].match(/'([a-z]+)'/g).map((s) => s.replace(/'/g, '')));
  for (const heroId of HEROES) {
    assert.ok(available.has(ULTIMATE_VFX[heroId].particleKind),
      `${heroId} asks for ${ULTIMATE_VFX[heroId].particleKind}, which the pool cannot draw`);
  }
});

test('the five ultimates do not look the same', () => {
  const elements = new Set(HEROES.map((h) => ULTIMATE_VFX[h].element));
  const colours = new Set(HEROES.map((h) => ULTIMATE_VFX[h].color));
  assert.equal(elements.size, HEROES.length, 'each ultimate needs its own element');
  assert.equal(colours.size, HEROES.length, 'and its own colour, or the player cannot tell them apart');
});

test('a cast never asks for more particles than the frame has room for', () => {
  for (const tier of ['low', 'medium', 'high']) {
    const budget = graphics.getGraphicsProfile(tier).particleBudget;
    for (const heroId of HEROES) {
      for (const room of [0, 1, 3, 7, 40, budget]) {
        const plan = ultimateBurstPlan(heroId, room, tier);
        assert.ok(plan.particles <= room, `${heroId} at ${tier} wants ${plan.particles} with room ${room}`);
        for (const burst of plan.bursts) {
          assert.ok(burst.count >= 1, 'a burst of zero particles is not a burst');
        }
      }
    }
  }
});

test('an empty budget still rings, and says it was trimmed', () => {
  for (const heroId of HEROES) {
    const plan = ultimateBurstPlan(heroId, 0, 'high');
    assert.deepEqual(plan.bursts, [], 'nothing to spawn with no room');
    assert.equal(plan.particles, 0);
    assert.equal(plan.trimmed, true);
    assert.ok(plan.ringRadius > 0, 'the ring is one mesh and must still play');
    assert.ok(plan.shake > 0);
  }
});

test('low quality pays less than high for the same cast', () => {
  for (const heroId of HEROES) {
    const low = ultimateBurstPlan(heroId, 500, 'low');
    const high = ultimateBurstPlan(heroId, 500, 'high');
    assert.ok(low.particles < high.particles, `${heroId} costs the same at low and high`);
    assert.ok(high.particles <= ULTIMATE_VFX[heroId].burstParticles * ULTIMATE_VFX[heroId].bursts);
  }
});

test('a NaN or negative room cannot produce a negative burst', () => {
  for (const room of [Number.NaN, -5, 0.4]) {
    const plan = ultimateBurstPlan('marcus', room, 'high');
    assert.ok(plan.particles >= 0);
    assert.ok(plan.bursts.every((b) => Number.isFinite(b.count) && b.count >= 1));
  }
});

test('the cast in the engine goes through the plan', () => {
  assert.match(engine, /ultimateBurstPlan\(id, room, this\.graphics\.tier as GraphicsTier\)/,
    'the ultimate has to build its VFX from the plan');
  assert.match(engine, /Math\.max\(0, this\.graphics\.particleBudget - this\.particles\.length\)/,
    'and pass the room it actually has');
  assert.match(engine, /this\.createShockwave\(this\.playerX, PLAYER_Z, plan\.ringRadius, plan\.ringColor\)/,
    'the ring has to be drawn');
});
