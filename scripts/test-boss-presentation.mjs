import test from 'node:test';
import assert from 'node:assert/strict';
import { readSource } from './lib-repo-source.mjs';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: pres } = await loadTsGraph('../src/game/bossPresentation.ts');
const read = (rel) => readSource(rel);

/** The death numbers the engine used for every boss before the mini-boss was told apart. */
const LEGACY_DEATH = { radius: 6, damage: 200, color: 0xff2a55, slowMoSec: 0.75, haptic: [50, 30, 80] };

test('a mini-boss and a main boss are told apart at every presentation site', () => {
  const mini = {
    arrival: pres.bossArrival('mini', 3),
    death: pres.bossDeath('mini'),
    scale: pres.bossRigScaleMult('mini'),
  };
  const main = {
    arrival: pres.bossArrival('main', 2),
    death: pres.bossDeath('main'),
    scale: pres.bossRigScaleMult('main'),
  };

  // Every site has to differ, and each difference has to be a real value: "different" is worthless
  // if the mini-boss's answer is empty, a zero radius or a scale of one.
  assert.equal(mini.arrival.barName, 'MINI-BOSS', 'the bar name is where the kind is said');
  assert.ok(mini.arrival.flashSec > 0, 'the arrival must be visible for long enough to notice');
  assert.notEqual(mini.arrival.barName, main.arrival.barName);

  assert.equal(main.arrival.barName, 'BOSS Mk II', 'a main boss is named by its mark');
  assert.ok(main.arrival.flashSec > 0);

  assert.ok(mini.scale > 0 && mini.scale < 1, 'a mini-boss is smaller than its archetype');
  assert.equal(main.scale, 1);
  assert.notEqual(mini.scale, main.scale);

  assert.ok(mini.death.radius > 0 && mini.death.radius < main.death.radius);
  assert.ok(mini.death.damage > 0 && mini.death.damage < main.death.damage);
  assert.notEqual(mini.death.color, main.death.color);
  assert.ok(mini.death.slowMoSec >= 0 && mini.death.slowMoSec < main.death.slowMoSec);
  assert.notEqual(mini.death.haptic.join(','), main.death.haptic.join(','));
});

test('a main boss and every campaign boss keep the death the engine has always used', () => {
  for (const kind of ['main', 'sector', 'liberation']) {
    assert.deepEqual(pres.bossDeath(kind), LEGACY_DEATH, `${kind} must die exactly as it did`);
    assert.equal(pres.bossRigScaleMult(kind), 1, `${kind} must keep its size`);
  }
  // A campaign boss announces itself with its own name through its own path, so this must add
  // nothing rather than putting an Endless highlight on a campaign stage.
  for (const kind of ['sector', 'liberation']) {
    assert.equal(pres.bossArrival(kind, 1, 'THE WARDEN').flashSec, 0);
    assert.equal(pres.bossArrival(kind, 1, 'THE WARDEN').barName, 'THE WARDEN');
  }
});

test('the endless spawn presents the boss the clock actually sent', async () => {
  const engine = await read('src/game/GameEngine.ts');
  assert.ok(engine.includes('boss.bossEndlessMark = event.mark;'), 'the mark must reach the entity');
  assert.ok(
    engine.includes('this.presentBossArrival(boss, event.kind, event.mark);'),
    'the spawn path must present the kind it already holds'
  );
  assert.ok(
    engine.includes('const mult = bossRigScaleMult(kind);') &&
      engine.includes('if (mult !== 1) boss.rig.root.scale.multiplyScalar(mult);'),
    'the rig site must read the kind'
  );
  assert.ok(
    engine.includes('const arrival = bossArrival(kind, mark);') &&
      engine.includes('this.bossArrivalSec = arrival.flashSec;'),
    'the arrival must land on the boss bar name'
  );
});

test('the arrival adds no height and covers no road', async () => {
  const engine = await read('src/game/GameEngine.ts');
  const start = engine.indexOf('private presentBossArrival');
  assert.ok(start > 0, 'presentBossArrival must exist');
  const body = engine.slice(start, engine.indexOf('\n  }', start));
  // World text at the horizon cannot be read on a phone: the archetype spotlight had to move to a
  // chip for exactly that reason.
  assert.equal(body.includes('emitFloating'), false, 'a boss arrival must not use world-positioned text');
  // And a banner is worse in a different way. Measured at the arrival frame on a 390-wide screen, a
  // banner above the bar covered 88 of the mini-boss's 93 pixels - the announcement hid the thing it
  // announced. The bar's own name costs no height, so that is where the kind is said.
  assert.equal(body.includes('bossBannerText'), false, 'an arrival banner hides the boss it announces');
  assert.ok(body.includes('this.bossArrivalSec = arrival.flashSec;'), 'the arrival must set the flash');
});

test('the arrival flash reaches the bar name on screen', async () => {
  const hud = await read('src/game/engine/HudBridge.ts');
  assert.ok(hud.includes('bossArrivalSec: src.bossArrivalSec'), 'the snapshot must carry the flash');
  const screen = await read('src/games/last-stand/LastStandGame.tsx');
  assert.ok(screen.includes('hud.bossArrivalSec > 0'), 'the bar name must use it, or nothing is announced');
});

test('the kill uses the kind for the blast, the slow-motion and the haptic', async () => {
  const engine = await read('src/game/GameEngine.ts');
  assert.ok(engine.includes('const death = bossDeath(this.bossKindFor(z));'));
  assert.ok(engine.includes('this.slowMoTimer = death.slowMoSec;'));
  assert.ok(engine.includes('sound.haptic(death.haptic);'));
  assert.ok(engine.includes('this.spawnExplosion(z.rig.root.position, death.radius, death.damage, death.color);'));
  // The old hard-coded death must be gone, or the new values are decoration next to it.
  assert.equal(
    engine.includes('this.spawnExplosion(z.rig.root.position, 6.0, 200, 0xff2a55);'),
    false,
    'the main-boss blast is no longer the only blast'
  );
});

test('killing one boss does not take another boss health bar off the screen', async () => {
  const engine = await read('src/game/GameEngine.ts');
  assert.match(engine, /if \(this\.bossEntity === z\) \{\s*this\.bossEntity = this\.zombies\.find\(\(other\) => other !== z && other\.type === 'boss' && !other\.dying\) \?\? null;/, 'the bar goes to the boss still standing');
});

test('the boss health bar names the boss the player is fighting', async () => {
  const hud = await read('src/game/engine/HudBridge.ts');
  assert.ok(hud.includes('src.bossEntity.bossEndlessKind'), 'the bar name must read the kind');
  assert.ok(hud.includes('.barName'), 'and use the kind’s own name');
  assert.ok(
    hud.includes('src.currentChapter.bossNameEn'),
    'a campaign boss must still be named by its chapter'
  );
});

test('a per-spawn size does not follow a rig back into the pool', async () => {
  const mesh = await read('src/game/characterMesh.ts');
  assert.ok(mesh.includes('if (rig.baseScale) rig.root.scale.copy(rig.baseScale);'));
  assert.equal(
    (mesh.match(/baseScale: root\.scale\.clone\(\)/g) ?? []).length,
    2,
    'both rig builders (the GLB path and the fallback) must record the scale they were built at'
  );
});

test('a phase warning does not grow a panel over the boss', async () => {
  const screen = await read('src/games/last-stand/LastStandGame.tsx');
  // As a block above the bar it carried padding and a bottom margin, so it grew the boss bar upward
  // into the road: 73% of the boss covered at the phase-change frame on a 390-wide screen, 72% on a
  // 360. A warning that hides the thing it tells you to watch is worse than no warning.
  assert.equal(
    /\{hud\.bossBanner && \(/.test(screen),
    false,
    'the phase warning must not render as its own block above the bar'
  );
  assert.ok(
    screen.includes('hud.bossBanner ??'),
    'it must take the slot the phase counter already occupies, so the row height does not change'
  );
});
