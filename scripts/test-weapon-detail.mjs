import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { weaponGeometry, weaponClassOf, MAG_EXTENSION_PER_TIER } = await import('../src/game/weaponGeometry.ts');
const mesh = await readFile(new URL('../src/game/characterMesh.ts', import.meta.url), 'utf8');
const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
const game = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

const part = (geo, name) => geo.parts.find((p) => p.name === name);
const REQUIRED = ['receiver_upper', 'receiver_lower', 'barrel', 'muzzle_device', 'handguard', 'grip', 'trigger', 'stock_pad', 'optic_body', 'optic_lens'];

test('every weapon has the parts that make it a weapon', () => {
  for (const id of ['ar_m4', 'smg_mp5', 'sg_m870', 'sr_m24']) {
    const geo = weaponGeometry(id);
    for (const name of REQUIRED) {
      if (name === 'optic_body' || name === 'optic_lens') {
        const optic = part(geo, 'optic_body') || part(geo, 'scope_body');
        assert.ok(optic, `${id} has no optic`);
        continue;
      }
      assert.ok(part(geo, name), `${id} is missing ${name}`);
    }
    assert.ok(geo.parts.length >= 16, `${id} has only ${geo.parts.length} parts: that is the old box model`);
  }
});

test('the classes are actually different shapes', () => {
  const rifle = weaponGeometry('ar_m4');
  const smg = weaponGeometry('smg_mp5');
  const sniper = weaponGeometry('sr_m24');
  const shotgun = weaponGeometry('sg_m870');
  assert.equal(weaponClassOf('ar_m4'), 'rifle');
  assert.ok(sniper.muzzleZ < rifle.muzzleZ, 'a sniper has to be longer than a rifle');
  assert.ok(smg.muzzleZ > rifle.muzzleZ, 'an SMG has to be shorter than a rifle');
  assert.ok(shotgun.muzzleZ < smg.muzzleZ, 'a shotgun has to be longer than an SMG');
  assert.ok(part(sniper, 'scope_lens'), 'the sniper gets a scope with a lens, not a red dot block');
  assert.ok(part(rifle, 'optic_lens') && !part(rifle, 'scope_lens'), 'the rifle keeps the red dot');
  assert.equal(part(shotgun, 'magazine'), undefined, 'a pump shotgun has no detachable magazine');
});

test('a magazine upgrade is visible on the weapon', () => {
  const base = weaponGeometry('ar_m4');
  const tiers = [1, 2, 3].map((tier) => weaponGeometry('ar_m4', { magazine: tier }));
  const magLength = (geo) => part(geo, 'magazine').shape.size[1];
  assert.ok(magLength(tiers[0]) > magLength(base), 'tier 1 has to lengthen the magazine');
  assert.ok(magLength(tiers[2]) > magLength(tiers[1]), 'and each tier has to be longer than the last');
  assert.ok(
    Math.abs(magLength(tiers[2]) - (magLength(base) + 3 * MAG_EXTENSION_PER_TIER)) < 1e-9,
    'the growth has to follow the constant, not a number typed twice'
  );
  for (const [i, geo] of tiers.entries()) {
    assert.ok(part(geo, `mag_band_${i + 1}`), `tier ${i + 1} needs its own band so the tier is countable`);
  }
});

test('a tactical upgrade is visible too, and stops at tier three', () => {
  const base = weaponGeometry('ar_m4');
  assert.equal(part(base, 'tactical_module'), undefined, 'nothing hangs under the barrel at tier 0');
  const tiers = [1, 2, 3].map((tier) => weaponGeometry('ar_m4', { tactical: tier }));
  for (const [i, geo] of tiers.entries()) {
    assert.ok(part(geo, 'tactical_module'), `tier ${i + 1} needs the module`);
    assert.ok(part(geo, `tactical_lens_${i + 1}`), `tier ${i + 1} needs its own lens`);
  }
  const clamped = weaponGeometry('ar_m4', { tactical: 9, magazine: 9 });
  assert.equal(clamped.parts.length, tiers[2].parts.length + 3, 'tiers clamp at three, they do not keep growing');
});

test('the builder draws the spec, and the engine feeds it the owned tiers', () => {
  assert.match(mesh, /const geometry = weaponGeometry\(weapon\.id, attachments\);/, 'the mesh must come from the spec');
  assert.match(mesh, /mesh\.name = part\.name/, 'named parts, so a test or a debug view can find them');
  assert.match(engine, /createHeroRig\(hero, weapon, false, false, this\.attachmentLevels\)/, 'the lobby showcase needs the tiers');
  assert.match(engine, /public setAttachments\(levels: AttachmentLevels\): void \{/, 'the engine has to accept a tier change');
  assert.match(engine, /this\.showLobbyHero\(this\.lobbyHeroDef, this\.lobbyWeaponDef, true\)/, 'and rebuild the showcase when it changes');
  assert.match(game, /engineRef\.current\?\.setAttachments\(profile\.attachmentLevels \|\| \{\}\)/, 'the screen must push the profile tiers down');
  assert.match(game, /profile\.attachmentLevels\]\);/, 'an Armory purchase has to retrigger the showcase');
});
