/**
 * Crownfall's look: the drawn icons cover every symbol the game shows, the effects stay one draw
 * with a hard cap, and every scenery model is shipped and listed for offline play.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
import { readSource } from './lib-repo-source.mjs';

const bundle = async (entry) => {
  const out = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
};

const { splitCfIcons, cfIconUrl } = await bundle('src/games/crownfall/icons.ts');
assert.deepEqual(splitCfIcons('+3 🪙'), ['+3 ', { icon: 'coin' }]);
assert.deepEqual(splitCfIcons('⚔️⚡'), [{ icon: 'swords' }, { icon: 'bolt' }]);
assert.deepEqual(splitCfIcons('constructor'), ['constructor']);
assert.ok(decodeURIComponent(cfIconUrl('coin')).includes('<svg'));

// Any emoji in the game's files must have a drawing, or it shows up as the phone's own emoji.
for (const file of ['CrownfallEngine.ts', 'CrownfallGame.tsx', 'data.ts']) {
  const code = (await readSource(`src/games/crownfall/${file}`)).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  for (const [symbol] of code.matchAll(/\p{Extended_Pictographic}\uFE0F?|★/gu)) {
    assert.ok(typeof splitCfIcons(symbol)[0] === 'object' && splitCfIcons(symbol).length === 1, `${file}: ${symbol} has no drawn icon`);
  }
}

const { CfFx, CF_FX_CAPACITY } = await bundle('src/games/crownfall/fx.ts');
const fx = new CfFx();
for (let i = 0; i < 100; i++) fx.explosion(0, 0);
assert.equal(fx.count, CF_FX_CAPACITY, 'effects never outgrow their buffer');
fx.update(0.016);
assert.equal(fx.mesh.count, fx.count);
for (let i = 0; i < 90; i++) fx.update(0.016);
assert.equal(fx.count, 0, 'every effect ends');

const manifest = fs.readFileSync('public/asset-manifest.json', 'utf8');
const names = [...(await readSource('src/games/crownfall/scenery.ts')).split('const FILES = {')[1].split('}')[0].matchAll(/'([^']+)'/g)].map((m) => m[1]);
assert.ok(names.length > 20);
for (const name of names) {
  for (const ext of ['gltf', 'bin']) {
    assert.ok(fs.existsSync(`public/models/crownfall/${name}.${ext}`), `${name}.${ext} is missing`);
    assert.ok(manifest.includes(`/models/crownfall/${name}.${ext}`), `${name}.${ext} is not in the asset manifest`);
  }
}
console.log('Crownfall look: icons, effects and scenery files OK');
