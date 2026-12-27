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
