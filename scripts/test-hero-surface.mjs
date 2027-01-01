import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';
import { readSource } from './lib-repo-source.mjs';

const { mod } = await loadTsGraph('../src/game/heroSurface.ts');
const { heroSurfaceFor, heroBodyTint } = mod;

test('armour is a conductor and cloth is not', () => {
  const plate = heroSurfaceFor('soldier_chest_plate');
  const cloth = heroSurfaceFor('soldier_torso_cloth');
  assert.ok(plate.metalness > 0.4, `armour at ${plate.metalness}`);
  assert.ok(plate.roughness < 0.45, `armour roughness ${plate.roughness}`);
  assert.ok(cloth.metalness < 0.1, `cloth at ${cloth.metalness}`);
  assert.ok(cloth.roughness > 0.8, `cloth roughness ${cloth.roughness}`);
  assert.ok(plate.metalness > cloth.metalness && plate.roughness < cloth.roughness, 'the two must not read alike');
});

test('a glove is a glove, even when the name also says armour', () => {
  const glove = heroSurfaceFor('armour_glove_left');
  assert.ok(glove.roughness > 0.6, 'the darker, matte rule wins over the plate rule');
  assert.ok(glove.tint < 0.75, 'and gloves sit darker than the plates around them');
});

test('a name nothing recognises keeps the response the rig had before', () => {
  const unknown = heroSurfaceFor('mesh_0042');
  assert.equal(unknown.roughness, 0.74);
  assert.equal(unknown.metalness, 0.04);
  assert.equal(unknown.tint, 1, 'an unknown part is not tinted down either');
});

test('every response is inside a usable range, whatever the name', () => {
  for (const name of ['', 'x', 'BOOT', 'Helm_L', 'cloth_sleeve_R', 'pauldron', 'mesh_1']) {
    for (const heavy of [false, true]) {
      const s = heroSurfaceFor(name, heavy);
      assert.ok(s.roughness > 0.05 && s.roughness <= 1, `${name}: roughness ${s.roughness}`);
      assert.ok(s.metalness >= 0 && s.metalness <= 1, `${name}: metalness ${s.metalness}`);
      assert.ok(s.tint > 0 && s.tint <= 1, `${name}: tint ${s.tint}`);
    }
  }
});

test('the heavy hero has the glossier plates, and only the plates', () => {
  const light = heroSurfaceFor('soldier_helm', false);
  const heavy = heroSurfaceFor('soldier_helm', true);
  assert.ok(heavy.roughness < light.roughness, 'heavy armour is the one that has to catch the sun');
  assert.equal(heroSurfaceFor('soldier_torso_cloth', true).roughness, heroSurfaceFor('soldier_torso_cloth', false).roughness);
});

test('the body is no longer pure white', () => {
  const tinted = heroBodyTint(1);
  assert.notEqual(tinted, 0xffffff, 'a white albedo clips a pale map under a strong key');
  assert.ok(((tinted >> 16) & 0xff) > 0xc0, 'but it is still a light body');
  assert.ok(heroBodyTint(0.6) < heroBodyTint(1), 'and a darker part comes out darker');
});

test('the rig applies the split and puts a dark pool under the hero', async () => {
  const mesh = await readSource('src/game/characterMesh.ts');
  assert.match(mesh, /const surface = heroSurfaceFor\(meshName, heavy\);/, 'the split comes from the mesh name');
  assert.match(mesh, /mat\.roughness = surface\.roughness;/);
  assert.match(mesh, /mat\.metalness = surface\.metalness;/);
  const shadeAt = mesh.indexOf('const groundShade = new THREE.Mesh(');
  assert.ok(shadeAt > 0, 'the hero gets a darker ground at all');
  assert.match(mesh.slice(Math.max(0, shadeAt - 700), shadeAt), /if \(!isSquadmate\) \{/, 'only the main hero, not the squadmates');
  assert.match(mesh.slice(shadeAt, shadeAt + 120), /CircleGeometry\(4\.2, 40\)/, 'a pool that reaches past him, not a contact patch');
});
