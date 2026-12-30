import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

/**
 * The merge must change how a mesh is submitted, never what it does.
 *
 * Zaki's note: the merged mesh took castShadow and receiveShadow with `some()` over the bucket, so a
 * piece that never cast a shadow started casting one the moment it shared a material with something
 * that did. That is a visible change nobody asked for, and it surfaces days later as a dark patch
 * under a small prop blamed on the lighting.
 */

const require = createRequire(new URL('../package.json', import.meta.url));
const ts = (await import('typescript')).default;
const THREE = await import(pathToFileURL(require.resolve('three')).href);

async function loadMerge() {
  const file = fileURLToPath(new URL('../src/game/segmentMerge.ts', import.meta.url));
  let out = ts.transpileModule(await readFile(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  out = out.split(`from 'three'`).join(`from "${pathToFileURL(require.resolve('three')).href}"`);
  out = out
    .split(`'three/examples/jsm/utils/BufferGeometryUtils.js'`)
    .join(`"${pathToFileURL(require.resolve('three/examples/jsm/utils/BufferGeometryUtils.js')).href}"`);
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const { mergeStaticByMaterial } = await loadMerge();

const box = () => new THREE.BoxGeometry(1, 1, 1);

test('a merge does not give a mesh a shadow it did not cast', () => {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0x808080 });

  const caster = new THREE.Mesh(box(), material);
  caster.position.set(0, 0, 0);
  caster.castShadow = true;
  caster.receiveShadow = true;

  const quiet = new THREE.Mesh(box(), material);
  quiet.position.set(4, 0, 0);
  quiet.castShadow = false;
  quiet.receiveShadow = false;

  group.add(caster, quiet);
  const result = mergeStaticByMaterial(group);

  const meshes = [];
  result.group.traverse((node) => node.isMesh && meshes.push(node));
  assert.equal(meshes.length, 2, 'pieces that disagree about shadows must not share one merged mesh');
  const casters = meshes.filter((mesh) => mesh.castShadow);
  assert.equal(casters.length, 1, 'exactly one merged mesh casts, the one whose pieces cast');
  assert.equal(casters[0].receiveShadow, true, 'and it keeps its receive flag');
  const quietMerged = meshes.find((mesh) => !mesh.castShadow);
  assert.equal(quietMerged.receiveShadow, false, 'the quiet piece must not start receiving either');
});

test('pieces that agree still merge into one', () => {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0x808080 });
  for (const x of [0, 4, 8]) {
    const mesh = new THREE.Mesh(box(), material);
    mesh.position.set(x, 0, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const result = mergeStaticByMaterial(group);
  let count = 0;
  result.group.traverse((node) => node.isMesh && (count += 1));
  assert.equal(count, 1, 'a shared material with agreeing flags is still one submission');
  assert.equal(result.after, 1);
});
