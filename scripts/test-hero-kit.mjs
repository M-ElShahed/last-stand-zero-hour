/**
 * The heroes read as one squad and as five people.
 *
 * The bodies come from three sources, and one hero used to be an untextured mannequin. What holds
 * the look together is the kit, so these are the rules a new loadout or a refactor could break
 * without anything failing to compile.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readSource as read, repoPath } from './lib-repo-source.mjs';

const bundled = await build({
  entryPoints: [repoPath('src/game/heroLoadout.ts')],
  bundle: true,
  write: false,
  format: 'esm',
});
const { HERO_LOADOUTS } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
);
const loader = await read('src/game/modelLoader.ts');
const gear = await read('src/game/heroGear.ts');
const mesh = await read('src/game/characterMesh.ts');

const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const distance = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

test('every hero has a loadout, and no two carry the same thing on their back', () => {
  const ids = Object.keys(HERO_LOADOUTS).sort();
  assert.deepEqual(ids, ['elena', 'marcus', 'nour', 'sara', 'tarek']);
  const packs = ids.map((id) => HERO_LOADOUTS[id].backpack);
  assert.equal(new Set(packs).size, packs.length, 'the pack is what the combat camera sees of a hero');
  for (const pack of ['assault', 'rifleCase', 'ammo', 'medic']) {
    assert.ok(gear.includes(`kit.backpack === '${pack}'`), `${pack} is never modelled`);
  }
});

test('accent colours stay far enough apart to tell squadmates from each other', () => {
  const entries = Object.entries(HERO_LOADOUTS);
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const d = distance(entries[i][1].colors.accent, entries[j][1].colors.accent);
      assert.ok(d > 60, `${entries[i][0]} and ${entries[j][0]} share an accent (${d.toFixed(0)})`);
    }
  }
});

test('the heroes who shipped in street clothes are fully dressed', () => {
  for (const id of ['elena', 'sara', 'nour']) {
    const kit = HERO_LOADOUTS[id];
    assert.ok(kit.carrier && kit.sleeves && kit.gloves && kit.boots && kit.headgear !== 'none', `${id} is not dressed for the road`);
  }
});

test('no hero is the mannequin, and the zombies keep the clips they borrow from it', () => {
  const heroes = /const HERO_ASSET_CONFIGS[^=]*=\s*\{([\s\S]*?)\n\};/.exec(loader)[1];
  assert.doesNotMatch(heroes, /url: '\/models\/hero_tarek\.glb'/);
  assert.match(loader, /ZOMBIE_LOCOMOTION_URLS = \['\/models\/hero_tarek\.glb'\]/);
});

test('kit is built once per hero on load, and a failure leaves the hero playable', () => {
  assert.match(loader, /try \{\s*dressHero\(heroId, asset\.scene, asset\.height\);\s*\} catch/);
  assert.doesNotMatch(mesh, /dressHero/, 'dressing per rig would rebuild the kit for every squadmate');
  assert.match(mesh, /startsWith\('hero_gear'\)/, 'the kit must not be repainted as if it were the body');
});

test('a squadmate pooled as a block figure is replaced once their model has loaded', async () => {
  const engine = await read('src/game/GameEngine.ts');
  assert.match(engine, /if \(rig && !rig\.isGlb && modelStore\.heroes\[hero\.id\]\) \{/);
});
