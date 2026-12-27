import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadTypeScript(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

const ammo = await loadTypeScript('../src/game/weaponAmmo.ts');
const plate = await loadTypeScript('../src/game/armorPlating.ts');
const cfg = { magazineSize: 3, reloadSec: 1.5 };

test('a full magazine fires, an empty one does not', () => {
  const s = ammo.createAmmoState(cfg);
  assert.equal(ammo.canFire(s), true);
  assert.equal(ammo.consumeRound(s), true);
  assert.equal(ammo.consumeRound(s), true);
  assert.equal(ammo.consumeRound(s), true);
  assert.equal(s.inMagazine, 0);
  assert.equal(ammo.canFire(s), false);
  assert.equal(ammo.consumeRound(s), false, 'an empty magazine must not fire');
});

test('reloading refills only when it finishes', () => {
  const s = ammo.createAmmoState(cfg);
  ammo.consumeRound(s); ammo.consumeRound(s); ammo.consumeRound(s);
  assert.equal(ammo.startReload(s, cfg), true);
  assert.equal(ammo.canFire(s), false, 'cannot fire mid-reload');
  assert.equal(ammo.tickAmmo(s, cfg, 1.0), false);
  assert.equal(s.inMagazine, 0, 'rounds are not restored before the reload completes');
  assert.equal(ammo.tickAmmo(s, cfg, 0.6), true, 'completion is reported once');
  assert.equal(s.inMagazine, cfg.magazineSize);
  assert.equal(s.reloads, 1);
  assert.equal(ammo.tickAmmo(s, cfg, 0.6), false, 'no second completion');
});

test('a manual reload is allowed before the magazine is empty, but not when it is full', () => {
  const s = ammo.createAmmoState(cfg);
  assert.equal(ammo.startReload(s, cfg), false, 'no reload on a full magazine');
  ammo.consumeRound(s);
  assert.equal(ammo.startReload(s, cfg), true, 'reloading early is a choice the player can make');
  assert.equal(ammo.startReload(s, cfg), false, 'already reloading');
});

test('the reload keeps partial rounds until it completes, then tops up to full', () => {
  const s = ammo.createAmmoState(cfg);
  ammo.consumeRound(s);
  ammo.startReload(s, cfg);
  assert.equal(s.inMagazine, 2);
  ammo.tickAmmo(s, cfg, 2);
  assert.equal(s.inMagazine, 3);
});

test('the HUD ratio stays bounded', () => {
  const s = ammo.createAmmoState(cfg);
  assert.equal(ammo.ammoRatio(s, cfg), 1);
  ammo.consumeRound(s);
  assert.ok(Math.abs(ammo.ammoRatio(s, cfg) - 2 / 3) < 1e-9, 'two of three rounds left');
  assert.equal(ammo.ammoRatio({ ...s, inMagazine: -5 }, cfg), 0);
});

test('the per-weapon magazines leave a real hole in the firing line', () => {
  const ar = ammo.ammoConfigFor('ar_m4');
  assert.equal(ar.magazineSize, 24);
  const rates = { ar_m4: 5.8, smg_mp5: 10, sg_m870: 2.15, sr_m24: 1.85 };
  for (const id of Object.keys(rates)) {
    const cfg = ammo.ammoConfigFor(id);
    const secToEmpty = cfg.magazineSize / rates[id];
    assert.ok(secToEmpty >= 2.8 && secToEmpty <= 4.4, `${id} fires for ${secToEmpty.toFixed(2)}s`);
    assert.ok(cfg.reloadSec >= 1.5, `${id} reload is a real hole`);
  }
  assert.deepEqual(ammo.ammoConfigFor('unknown_weapon'), ar, 'an unknown weapon falls back to the rifle');
});

test('armour eats most of a hit while it holds, and passes everything once broken', () => {
  const p = plate.createPlating(100);
  const first = plate.applyPlating(p, 50);
  assert.equal(first.absorbed, 35, '70% of a 50 damage hit is eaten');
  assert.equal(first.through, 15);
  assert.equal(p.pool, 65);
  assert.equal(first.broke, false);

  const second = plate.applyPlating(p, 200);
  assert.equal(second.absorbed, 65);
  assert.equal(second.through, 135);
  assert.equal(second.broke, true);
  assert.equal(p.broken, true);

  const third = plate.applyPlating(p, 50);
  assert.equal(third.through, 50, 'a broken plate stops absorbing');
  assert.equal(third.absorbed, 0);
});

test('the plate scales with the enemy health, so stage scaling does not outgrow it', () => {
  assert.equal(plate.platingPoolFor(245), 196);
  assert.ok(plate.createPlating(plate.platingPoolFor(245)).pool > plate.createPlating(plate.platingPoolFor(150)).pool);
});
