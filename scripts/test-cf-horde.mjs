import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { readSource, repoPath } from './lib-repo-source.mjs';

/**
 * A Crownfall horde must cost the same number of draw calls however long the column is, and its
 * walk must play on the GPU from baked poses, not from a per-enemy skeleton.
 */

const require = createRequire(new URL('../package.json', import.meta.url));
const ts = (await import('typescript')).default;
const threeUrl = pathToFileURL(require.resolve('three')).href;
const THREE = await import(threeUrl);

async function loadHorde() {
  let out = ts.transpileModule(await readSource('src/games/crownfall/horde.ts'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  out = out.split(`from 'three'`).join(`from "${threeUrl}"`);
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const { HordeRenderer, parseCrowd, applyCrowdPoses } = await loadHorde();

async function loadModel(name) {
  const file = await readFile(repoPath(`public/models/crownfall/crowd/${name}.bin`));
  return { model: parseCrowd(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)), bytes: file.length };
}
const SOLDIERS = ['raider', 'runner', 'shield'];
const CREWS = ['archer', 'wizard'];

test('every baked character is light enough for its job', async () => {
  for (const name of [...SOLDIERS, ...CREWS]) {
    const { model, bytes } = await loadModel(name);
    const triangles = model.geometry.index.count / 3;
    // Soldiers march by the hundred; a stage has at most a handful of tower crews.
    const budget = SOLDIERS.includes(name) ? 2000 : 2600;
    assert.ok(triangles <= budget, `${name} has ${triangles} triangles`);
    assert.ok(bytes <= 330 * 1024, `${name} is ${bytes} bytes`);
  }
});

test('the poses are whole, stand on the ground and really move', async () => {
  for (const name of [...SOLDIERS, ...CREWS]) {
    const { model } = await loadModel(name);
    const { geometry, poses, frames } = model;
    const n = geometry.attributes.position.count;
    assert.equal(poses.image.width, n);
    assert.equal(poses.image.height, frames * 2);
    assert.ok(poses.image.data.every(Number.isFinite), `${name} has only finite poses`);
    assert.ok(Math.max(...geometry.index.array) < n, `${name} indices point at real vertices`);
    geometry.computeBoundingBox();
    assert.ok(Math.abs(geometry.boundingBox.min.y) < 0.01, `${name} stands on the ground`);
    let moved = 0;
    for (let i = 0; i < n * 4; i++) moved = Math.max(moved, Math.abs(poses.image.data[i] - poses.image.data[n * 4 * (frames >> 1) + i]));
    assert.ok(moved > 0.1, `${name} moves ${moved}`);
  }
});

test('one renderer is one draw call whatever the column length', async () => {
  const { model } = await loadModel('raider');
  for (const n of [1, 150, 400]) {
    const scene = new THREE.Scene();
    const horde = new HordeRenderer(model, n);
    scene.add(horde.mesh);
    for (let i = 0; i < n; i++) horde.setInstance(i, i * 0.1, -i * 0.1, 0, 1, i);
    horde.count = n;
    horde.flush();
    let meshes = 0;
    scene.traverse((o) => {
      if (o.isMesh) meshes += 1;
    });
    assert.equal(meshes, 1, `${n} soldiers are ${meshes} meshes`);
    assert.equal(horde.mesh.count, n);
    assert.equal(horde.mesh.geometry.attributes.aPhase.count, n);
    horde.dispose();
  }
});

test('count is clamped to capacity', async () => {
  const horde = new HordeRenderer((await loadModel('raider')).model, 10);
  horde.count = 50;
  assert.equal(horde.count, 10);
  horde.count = -3;
  assert.equal(horde.count, 0);
  horde.dispose();
});

test('the pose patch lands in the lit shader and in the shadow shader', () => {
  for (const [mat, lib] of [
    [new THREE.MeshLambertMaterial({ vertexColors: true }), THREE.ShaderLib.lambert],
    [new THREE.MeshDepthMaterial(), THREE.ShaderLib.depth],
  ]) {
    applyCrowdPoses(mat, { uTime: { value: 0 }, uStride: { value: 9 }, uPoses: { value: null }, uFrames: { value: 12 } });
    const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    mat.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /attribute float aPhase;/);
    assert.match(shader.vertexShader, /transformed = crowdPose\(0\);/);
    assert.ok(shader.uniforms.uTime && shader.uniforms.uPoses);
  }
});
