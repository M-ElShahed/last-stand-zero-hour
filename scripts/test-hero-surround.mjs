import test from 'node:test';
import assert from 'node:assert/strict';
import { readSource } from './lib-repo-source.mjs';

const mesh = await readSource('src/game/characterMesh.ts');
const look = await readSource('src/game/cityLook.ts');
const env = await readSource('src/game/environment.ts');
const street = await readSource('src/game/cityStreet.ts');

test('the main hero gets a pool of his own, and squadmates do not', () => {
  const at = mesh.indexOf('const groundShade = new THREE.Mesh(');
  assert.ok(at > 0, 'the hero needs a surround at all');
  assert.match(mesh.slice(Math.max(0, at - 400), at), /if \(!isSquadmate\) \{/, 'four squadmates with pools read as a smudge');
  assert.match(mesh.slice(at, at + 140), /CircleGeometry\(3\.2, 40\)/, 'a pool that reaches past his feet, not a contact patch');
});

test('the pool is local: it is a mesh under the hero, not a change to the road or the light', () => {
  assert.ok(!/color: 0xa8a8a8|color: 0x9c9c9c|color: 0x8e8e8e|color: 0x848484/.test(env + street), 'the road keeps the value the city gives it');
  assert.ok(!/LOOK_GRADE|gradeCityLook/.test(look), 'and there is no city-wide grade behind this');
});

test('the pool cannot be brighter than nothing: it is black with an alpha falloff', () => {
  const at = mesh.indexOf('function groundShadeMaterial');
  const body = mesh.slice(at, at + 1200);
  assert.match(body, /rgba\(0,0,0,0\.7\)/, 'the centre is dark');
  assert.match(body, /rgba\(0,0,0,0\)/, 'and it reaches transparent, so no hard rim of its own');
  assert.match(body, /depthWrite: false/, 'it must not occlude what is under it');
});
