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
        // A pump shotgun's sight is a bead on the barrel, not a box on a rail: the M870 carried the
        // rifle's red dot until it was given a bead, which is one of the reasons it read as a rifle.
        const optic = part(geo, 'optic_body') || part(geo, 'scope_body') || part(geo, 'bead_sight');
        assert.ok(optic, `${id} has no sight`);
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

test('the shotgun and the sniper differ in proportion, not in colour', () => {
  // What this catches: the M870 used the rifle template with a 0.74 barrel, so it was longer than
  // the M4 and as straight as the M24 - a sniper silhouette on a shotgun's class. Comparing colours
  // or part counts would have passed that. These are measured off the spec, not restated from it.
  const shotgun = weaponGeometry('sg_m870');
  const sniper = weaponGeometry('sr_m24');
  const rifle = weaponGeometry('ar_m4');
  const barrelLen = (geo) => part(geo, 'barrel').shape.height;
  const receiverLen = (geo) => part(geo, 'receiver_upper').shape.size[2];
  const receiverWidth = (geo) => part(geo, 'receiver_upper').shape.size[0];

  const shotgunRatio = barrelLen(shotgun) / receiverLen(shotgun);
  const sniperRatio = barrelLen(sniper) / receiverLen(sniper);
  assert.ok(
    shotgunRatio < sniperRatio * 0.8,
    `a shotgun is barrel-short next to a sniper: ${shotgunRatio.toFixed(2)} vs ${sniperRatio.toFixed(2)}`
  );
  assert.ok(
    barrelLen(shotgun) < barrelLen(rifle),
    'and shorter than the rifle, which it was not before this pass'
  );
  assert.ok(shotgun.muzzleZ > rifle.muzzleZ, 'the whole gun is shorter than the M4');
  assert.ok(
    receiverWidth(shotgun) > receiverWidth(sniper),
    'the shotgun receiver is the chunkiest in the game'
  );

  // The receiver cross-section is what carries the shotgun's mass in the lobby, so it is compared
  // against both other long guns by area, not just by width: shrinking it to the rifle's size has to
  // fail this test, which is the change that would quietly put the M870 back on the rifle template.
  const receiverArea = (geo) => {
    const size = part(geo, 'receiver_upper').shape.size;
    return size[0] * size[1];
  };
  assert.ok(
    receiverArea(shotgun) > receiverArea(rifle) * 1.3,
    `the shotgun receiver has to read as a block next to the rifle: ${receiverArea(shotgun).toFixed(4)} vs ${receiverArea(rifle).toFixed(4)}`
  );
  assert.ok(
    receiverArea(shotgun) > receiverArea(sniper) * 1.3,
    'and next to the sniper'
  );
  assert.ok(
    receiverArea(sniper) < receiverArea(shotgun),
    'a sniper receiver is a slim tube, not a block'
  );

  // The two parts no rifle or sniper has, which is what says "pump shotgun" at a glance.
  assert.ok(part(shotgun, 'magazine_tube'), 'a shotgun carries a tube magazine under the barrel');
  assert.ok(part(shotgun, 'pump_grip'), 'and a pump sleeve on it');
  assert.ok(part(shotgun, 'pump_rib_0'), 'ribbed, or the sleeve reads as a pipe');
  for (const geo of [sniper, rifle]) {
    assert.equal(part(geo, 'magazine_tube'), undefined);
    assert.equal(part(geo, 'pump_grip'), undefined);
  }
  assert.ok(!part(shotgun, 'scope_body') && !part(shotgun, 'scope_lens'), 'no scope');
  assert.ok(!part(shotgun, 'optic_body'), 'no box optic either: a bead, not a red dot');
  assert.ok(part(shotgun, 'bead_sight'), 'a bead sight');
  assert.ok(!part(shotgun, 'rail_tooth_0'), 'rail teeth are an AR detail');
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

test('the tactical module is a shape the player can see, and it does not change the outline', () => {
  for (const id of ['ar_m4', 'smg_mp5', 'sg_m870', 'sr_m24']) {
    const geo = weaponGeometry(id, { tactical: 3 });
    const handguard = part(geo, 'handguard');
    const module = part(geo, 'tactical_module');
    const mount = part(geo, 'tactical_mount');
    const band = part(geo, 'tactical_glow_band');
    const rear = part(geo, 'tactical_glow_rear');
    const grip = part(geo, 'grip');

    assert.ok(module && mount && band && rear, `${id} needs the module, its mount and its glow`);
    // The combat camera looks at the weapon from above and behind, so the rear face is the surface
    // the player actually sees. Without glow there the module is a dark shape in a dark scene.
    assert.ok(rear.position[2] > module.position[2], `${id}: the glowing rear cap is on the wrong face`);

    // Cross-section, not a stick: the module is nearly the handguard's size in both axes, so it
    // survives being seen from over the shoulder instead of only from the showcase camera.
    const hg = handguard.shape.size;
    const mod = module.shape.size;
    assert.ok(mod[0] >= hg[0] * 0.8, `${id}: module is ${mod[0]} wide against a ${hg[0]} handguard - too thin to see`);
    // Seen from the combat camera the handguard is directly above the module, so a module no wider
    // than the handguard is hidden behind it and never drawn. It has to peek out on both sides.
    assert.ok(mod[0] > hg[0], `${id}: module is not wider than the handguard and is occluded from above`);
    // And it must not become the widest thing on the weapon, or the class silhouette changes.
    const receiver = part(geo, 'receiver_upper').shape.size[0];
    assert.ok(mod[0] < receiver, `${id}: module is wider than the receiver, so it changes the outline`);
    assert.ok(mod[1] >= hg[1] * 0.5, `${id}: module is ${mod[1]} tall against a ${hg[1]} handguard - too thin to see`);

    // The mount has to actually join the two, or the module floats.
    const hgBottom = handguard.position[1] - hg[1] / 2;
    const mountTop = mount.position[1] + mount.shape.size[1] / 2;
    const mountBottom = mount.position[1] - mount.shape.size[1] / 2;
    const modTop = module.position[1] + mod[1] / 2;
    assert.ok(Math.abs(mountTop - hgBottom) < 1e-9, `${id}: the mount has to start at the handguard`);
    assert.ok(Math.abs(mountBottom - modTop) < 1e-9, `${id}: and end at the module`);

    // A glow band at least as wide as the module, so it reads in a dark run.
    assert.ok(band.shape.size[0] >= mod[0], `${id}: the glowing band is inside the module and will not show`);

    // The bound: no growth in the outline. Inside the handguard's length, above the grip.
    const modFront = module.position[2] - mod[2] / 2;
    const modBack = module.position[2] + mod[2] / 2;
    const hgFront = handguard.position[2] - hg[2] / 2;
    const hgBack = handguard.position[2] + hg[2] / 2;
    assert.ok(modFront > hgFront && modBack < hgBack, `${id}: the module pokes out of the handguard's length`);
    // The magazine is the lowest thing on every class, so the module stays above it: the weapon's
    // outline is the magazine's, and an attachment inside it cannot change what class is read.
    const mag = part(geo, 'magazine');
    const lowest = mag ? mag.position[1] - mag.shape.size[1] / 2 : grip.position[1] - grip.shape.size[1] / 2;
    assert.ok(module.position[1] - mod[1] / 2 > lowest, `${id}: the module hangs below the magazine and changes the silhouette`);
  }
});

test('the builder draws the spec, and the engine feeds it the owned tiers', () => {
  assert.match(mesh, /const geometry = weaponGeometry\(weapon\.id, attachments\);/, 'the mesh must come from the spec');
  assert.match(mesh, /for \(const part of geometry\.parts\)/, 'and every part of it is drawn');
  assert.match(mesh, /mesh\.name = `weapon_\$\{material\}`/, 'one named mesh per material, not one draw per part');
  assert.match(engine, /createHeroRig\(hero, weapon, false, false, this\.attachmentLevels\)/, 'the lobby showcase needs the tiers');
  assert.match(engine, /public setAttachments\(levels: AttachmentLevels\): void \{/, 'the engine has to accept a tier change');
  assert.match(engine, /this\.showLobbyHero\(this\.lobbyHeroDef, this\.lobbyWeaponDef, true\)/, 'and rebuild the showcase when it changes');
  assert.match(game, /engineRef\.current\?\.setAttachments\(profile\.attachmentLevels \|\| \{\}\)/, 'the screen must push the profile tiers down');
  assert.match(game, /profile\.attachmentLevels\]\);/, 'an Armory purchase has to retrigger the showcase');
});
