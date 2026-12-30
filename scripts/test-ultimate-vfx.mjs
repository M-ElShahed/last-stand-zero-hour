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
const specSource = await readFile(new URL('../src/game/ultimateVfx.ts', import.meta.url), 'utf8');

const HEROES = Object.keys(ultimates.HERO_ULTIMATES);

test('every hero that has an ultimate has a look for it', () => {
  for (const heroId of HEROES) {
    const spec = ULTIMATE_VFX[heroId];
    assert.ok(spec, `${heroId} has an ultimate and no VFX spec`);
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
  const rings = new Set(HEROES.map((h) => ULTIMATE_VFX[h].ringColor));
  const labels = new Set(HEROES.map((h) => ULTIMATE_VFX[h].labelColor));
  assert.equal(rings.size, HEROES.length, 'each ultimate needs its own ring colour');
  assert.equal(labels.size, HEROES.length, 'and its own label colour');
});

test('every field in a spec is one the engine reads', () => {
  // Zaki's rule: data nobody consumes reads like the feature does more than it does. If a field is
  // added here, it has to be read by the cast or it does not belong in the spec.
  const keys = Object.keys(ULTIMATE_VFX.marcus);
  for (const key of keys) {
    const read = new RegExp(`(plan|spec|ULTIMATE_VFX\\[[^\\]]+\\])\\.${key}\\b`);
    const consumed = read.test(engine) || read.test(specSource);
    assert.ok(consumed, `${key} is in the spec and nothing reads it`);
  }
});

test('low quality is a smaller ring, not just less confetti', () => {
  for (const heroId of HEROES) {
    const low = ultimateBurstPlan(heroId, 500, 'low');
    const high = ultimateBurstPlan(heroId, 500, 'high');
    assert.ok(low.ringRadius < high.ringRadius * 0.8, `${heroId}: the low ring is barely smaller`);
    assert.ok(low.shake > 0 && high.shake > 0);
  }
});

test('the cast shakes by its own spec, not one number for all five', () => {
  assert.match(engine, /const castShake = ULTIMATE_VFX\[this\.currentHero\.id\]\?\.shake/,
    'the shake has to come from the spec');
  assert.match(engine, /this\.vfxShake\.addTrauma\(castShake\)/, 'and it has to be the shake that is applied');
  assert.match(engine, /this\.shakeIntensity = castShake;/, 'both places, not one');
  const shakes = new Set(HEROES.map((h) => ULTIMATE_VFX[h].shake));
  assert.ok(shakes.size >= 4, 'the five casts cannot all shake the same amount');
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

test('the ring carries the identity when the particles are clamped away', () => {
  // Main's acceptance criterion: with twelve particles of room the five casts converge on the same
  // burst, so the ring alone has to say which hero cast it. The signature deliberately excludes
  // radius and colour - a bigger circle or a different colour is not a different shape.
  const signatures = HEROES.map((heroId) => {
    const plan = ultimateBurstPlan(heroId, 12, 'high');
    const r = plan.ring;
    return [r.shape, r.rings, r.height > 0 ? 'tall' : 'flat', r.lift > 0 ? 'lifted' : 'ground', r.steps].join('|');
  });
  assert.equal(new Set(signatures).size, HEROES.length,
    `two heroes share a ring signature under load: ${signatures.join(', ')}`);

  const shapes = new Set(HEROES.map((h) => ULTIMATE_VFX[h].ring.shape));
  assert.equal(shapes.size, HEROES.length, 'the five rings cannot be the same shape');
});

test('a tight budget converges the bursts, which is why the ring has to carry it', () => {
  const counts = HEROES.map((h) => ultimateBurstPlan(h, 12, 'high').bursts.reduce((n, b) => n + b.count, 0));
  assert.equal(new Set(counts).size, 1, 'with twelve particles of room every cast is the same size');
});

test('the ring keeps its shape at every tier - only its size changes', () => {
  for (const heroId of HEROES) {
    const shapes = ['low', 'medium', 'high'].map((t) => ultimateBurstPlan(heroId, 500, t).ring.shape);
    assert.equal(new Set(shapes).size, 1, `${heroId}: the ring changed shape with quality`);
    const low = ultimateBurstPlan(heroId, 500, 'low').ring.height;
    const high = ultimateBurstPlan(heroId, 500, 'high').ring.height;
    if (high > 0) assert.ok(low < high, `${heroId}: a tall ring has to be shorter at low`);
  }
});

test('marcus and nour are not the same effect in two colours', () => {
  // They share a ring family, a burst size and nearly a radius, so the burst kind was the only thing
  // left saying "these are two heroes". It was spark for both.
  assert.notEqual(ULTIMATE_VFX.marcus.particleKind, ULTIMATE_VFX.nour.particleKind);
  assert.notEqual(ULTIMATE_VFX.marcus.ring.shape, ULTIMATE_VFX.nour.ring.shape);
  assert.ok(
    Math.abs(ULTIMATE_VFX.marcus.shake - ULTIMATE_VFX.nour.shake) > 0.02 ||
      Math.abs(ULTIMATE_VFX.marcus.ringRadius - ULTIMATE_VFX.nour.ringRadius) > 0.6,
    'and they need more than a colour between them'
  );
});

test('the cast in the engine goes through the plan', () => {
  assert.match(engine, /ultimateBurstPlan\(id, room, this\.graphics\.tier as GraphicsTier\)/,
    'the ultimate has to build its VFX from the plan');
  assert.match(engine, /this\.particlePool\.room\(\)/, 'and the room has to come from the pool it spawns into');
  assert.match(engine, /Math\.max\(0, this\.graphics\.particleBudget - this\.particles\.length\)/,
    'bounded by the graphics budget as well');
  assert.match(engine, /this\.spawnUltimateRing\(plan\)/, 'the ring has to be drawn from the plan');
  // flat_shock is the default path - a ring that grows on the ground - and the other four are named
  // in the renderer because each changes how the mesh is placed or scaled.
  for (const shape of ['contract_pair', 'pillar', 'two_step', 'drop_heavy']) {
    assert.match(engine, new RegExp(`'${shape}'`), `${shape} has no branch in the renderer`);
  }
  assert.match(engine, /const flat = ring\.shape !== 'pillar'/, 'the flat shockwave is the default path');
});
