import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

/**
 * Wave 0A: a Crownfall horde must cost the same number of draw calls however long the
 * column is, and its walk must be in the shader, not in a per-enemy skeleton.
 */

const require = createRequire(new URL('../package.json', import.meta.url));
const ts = (await import('typescript')).default;
const threeUrl = pathToFileURL(require.resolve('three')).href;
const THREE = await import(threeUrl);

async function loadHorde() {
  const file = fileURLToPath(new URL('../src/games/crownfall/horde.ts', import.meta.url));
  let out = ts.transpileModule(await readFile(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  out = out.split(`from 'three'`).join(`from "${threeUrl}"`);
  out = out
    .split(`'three/examples/jsm/utils/BufferGeometryUtils.js'`)
    .join(`"${pathToFileURL(require.resolve('three/examples/jsm/utils/BufferGeometryUtils.js')).href}"`);
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const { HordeRenderer, buildGoblinGeometry, applyHordeWalk } = await loadHorde();

test('a goblin is light enough for hundreds on screen', () => {
  const geo = buildGoblinGeometry();
  const triangles = geo.attributes.position.count / 3;
  assert.ok(triangles <= 300, `goblin has ${triangles} triangles`);
  // 400 goblins stay under 120k triangles, inside a phone's comfortable frame budget.
  assert.ok(triangles * 400 <= 120000);
});

test('legs and arms are tagged for the shader walk, both sides', () => {
  const swing = Array.from(buildGoblinGeometry().attributes.aSwing.array);
  for (const tag of [0, 1, -1, 2, -2]) assert.ok(swing.includes(tag), `aSwing ${tag} present`);
});

test('one renderer is one draw call whatever the column length', () => {
  const geo = buildGoblinGeometry();
  for (const n of [1, 150, 400]) {
    const scene = new THREE.Scene();
    const horde = new HordeRenderer(geo, n);
    scene.add(horde.mesh);
    for (let i = 0; i < n; i++) horde.setInstance(i, i * 0.1, -i * 0.1, 0, 1, i);
    horde.count = n;
    horde.flush();
    let meshes = 0;
    scene.traverse((o) => {
      if (o.isMesh) meshes += 1;
    });
    assert.equal(meshes, 1, `${n} goblins are ${meshes} meshes`);
    assert.equal(horde.mesh.count, n);
    assert.equal(horde.mesh.geometry.attributes.aPhase.count, n);
    horde.dispose();
  }
});

test('count is clamped to capacity', () => {
  const horde = new HordeRenderer(buildGoblinGeometry(), 10);
  horde.count = 50;
  assert.equal(horde.count, 10);
  horde.count = -3;
  assert.equal(horde.count, 0);
  horde.dispose();
});

test('the walk patch lands in the vertex shader', () => {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  applyHordeWalk(mat, { uTime: { value: 0 }, uStride: { value: 9 } });
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  };
  mat.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /attribute float aSwing;/);
  assert.match(shader.vertexShader, /attribute float aPhase;/);
  assert.match(shader.vertexShader, /hordeAngle/);
  assert.ok(shader.uniforms.uTime && shader.uniforms.uStride);
});
