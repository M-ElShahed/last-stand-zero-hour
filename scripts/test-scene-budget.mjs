import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

/**
 * What the combat scene costs, counted from the scene graph.
 *
 * This exists because "the environment looks like boxes" is a statement about pixels and the fix for
 * it is geometry, and geometry on a phone is a budget. Without a number in the repo, every later
 * addition is argued from taste: one person says a cornice is cheap, another says the frame dropped
 * on their phone, and neither is checkable after the fact.
 *
 * What it counts, and what it does not:
 * - draw calls: one per visible mesh, `instanceCount` meshes counted as one each. That is what the
 *   renderer submits, not what the GPU does with it;
 * - triangles: from the geometry's index or position count, multiplied by instance count;
 * - materials: distinct material objects, because a material change is a shader change.
 *
 * It does not measure frame time - there is no GPU here. A budget breach is a warning about the
 * frame, not proof of a dropped one.
 *
 * The numbers printed are the baseline. They are the anchor for every environment change after this,
 * and the assertion fails rather than warns: a budget that only warns is a budget nobody reads.
 */

// The builders draw into 2D canvases for their textures. There is no DOM here, so a stub stands in:
// nothing in this file looks at pixels, only at how many things the scene will submit.
const fakeContext = () =>
  new Proxy(
    {},
    {
      get(_target, key) {
        if (key === 'createLinearGradient' || key === 'createRadialGradient') {
          return () => ({ addColorStop() {} });
        }
        if (key === 'measureText') return () => ({ width: 10 });
        if (key === 'getImageData') {
          return (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h });
        }
        if (key === 'canvas') return { width: 256, height: 256 };
        return () => {};
      },
    }
  );

globalThis.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    style: {},
    getContext: () => fakeContext(),
    toDataURL: () => '',
    addEventListener() {},
    removeEventListener() {},
  }),
};
globalThis.window = globalThis.window ?? { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };

const require = createRequire(new URL('../package.json', import.meta.url));
const three = await import(pathToFileURL(require.resolve('three')).href);

async function loadTs(filePath, cache = new Map()) {
  if (cache.has(filePath)) return cache.get(filePath);
  let out = ts.transpileModule(await readFile(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const specs = [...new Set([...out.matchAll(/from (['"])([^'"]+)\1/g)].map((m) => m[2]))];
  for (const spec of specs) {
    let url;
    if (spec.startsWith('.')) {
      // A filesystem path, not a URL path: a URL path on Windows is `/C:/...`, and on a path with a
      // space it is percent-encoded, so the module never loads for a reason that has nothing to do with
      // the code (the harness ticket's second fault class).
      let target = fileURLToPath(new URL(spec, pathToFileURL(filePath)));
      if (!/\.(ts|tsx)$/.test(target)) target += '.ts';
      url = await loadTs(target, cache);
    } else {
      url = pathToFileURL(require.resolve(spec)).href;
    }
    for (const quote of ['"', "'"]) out = out.split(`from ${quote}${spec}${quote}`).join(`from "${url}"`);
  }
  const href = `data:text/javascript;base64,${Buffer.from(out).toString('base64')}`;
  cache.set(filePath, href);
  return href;
}

const combatEnvironmentModule = await import(await loadTs(fileURLToPath(new URL('../src/game/combatEnvironment.ts', import.meta.url))));

/** One walk of a scene graph, counting what the renderer would submit. */
function measure(root) {
  let meshes = 0;
  let drawCalls = 0;
  let triangles = 0;
  const materials = new Set();
  root.traverse((node) => {
    if (!node.isMesh && !node.isInstancedMesh) return;
    meshes += 1;
    if (node.visible === false) return;
    const instances = node.isInstancedMesh ? node.count : 1;
    drawCalls += 1;
    materials.add(node.material);
    const geometry = node.geometry;
    if (!geometry) return;
    const positions = geometry.getAttribute?.('position');
    const count = geometry.index ? geometry.index.count : positions ? positions.count : 0;
    triangles += Math.floor(count / 3) * instances;
  });
  return { meshes, drawCalls, triangles, materials: materials.size };
}

/**
 * The combat environment, assembled by the same call the engine makes.
 *
 * Two corrections landed here. The outpost used to be added, and it is lobby geometry - it contributed
 * 15 draw calls and 9.2% of the measured scene for geometry no fight ever shows. And the scene used to
 * be assembled by this file alone, so adding fifty meshes to the engine's real `combatGroup` moved
 * nothing: the number never looked at that group. `assembleRoadInto` is the engine's own call now, and
 * the test holds the group it fills.
 *
 * What it still does not cover: everything the engine adds to `combatGroup` outside that call -
 * fighters, zombies, gates, barrels, projectiles. Those are dynamic and are not in this number, and the
 * comment says so rather than implying the budget is the frame.
 *
 * Measured on Alexandria, a daylight city. Cairo is fought at night on a street of its own, which
 * `test-night-look.mjs` holds to a lower number.
 */
function combatEnvironment() {
  const group = new three.Group();
  const built = combatEnvironmentModule.assembleRoadInto(group, { actId: 1, cityId: 'alexandria' });
  return { group, segments: built.segments };
}

const { group: combatScene, segments } = combatEnvironment();
const combat = measure(combatScene);

// The budget, anchored to the measurement this file prints: 105 draw calls, 3,078 triangles and 20
// materials for the sky and four road segments - the static combat scene, assembled by the engine's own
// call, after each segment is baked to one mesh per material.
//
// Draw calls are frozen at 105. The merge brought this from 149, and removing the two lamp halo cones
// from each of the four segments took it from 109 to 105: they were four submissions drawing a shape
// that did nothing, since the lamp's own light was already there. Nothing may raise this number. Each one is a separate submission with its own matrix and material, and
// 20 materials means 20 shader states before a single zombie is drawn. Nothing may raise it.
//
// This number used to be 163 because the measurement added `buildOutpostProps()`, which is lobby
// geometry: it is called from `createLobbyStageBackdrop()` and from no combat path. It was 15 draw
// calls, 412 triangles and 6 materials of headroom nobody earned, in a budget about the frame the
// player's device draws. The lobby keeps its own test; this one measures a fight.
//
// Triangles get 40,000 against today's 3,158. The environment is boxes and a box is twelve triangles,
// so there is no triangle pressure at all: a ceiling near the measurement would block the cornices and
// window bays that are the point of the pass. The pressure is draw calls, not polygons.
//
// What this does not measure: frame time. There is no GPU here, so a breach is a warning about the
// frame, not proof of a dropped one.
//
const BUDGET = {
  drawCalls: 105,
  triangles: 40_000,
};

test('the environment is measured, and the numbers are printed', () => {
  console.log(
    `combat environment: ${combat.drawCalls} draw calls, ${combat.meshes} meshes, ` +
      `${combat.triangles} triangles, ${combat.materials} materials, ${segments.length} road segments`
  );
  assert.ok(combat.drawCalls > 0, 'the counter must find something, or it is measuring an empty group');
  assert.ok(segments.length >= 4, 'the road builder must return the segments the engine adds');
});

test('the counter measures the group the engine fills, not a scene this file invented', () => {
  // Zaki's note: fifty meshes added to the real `combatGroup` left the suite green, because the test
  // built its own scene. The measurement is on the group `assembleRoadInto` fills now, so anything that
  // adds to that group - a prop, a cornice, a new piece of road furniture - moves the number and fails
  // the ratchet below.
  const probe = new three.Group();
  combatEnvironmentModule.assembleRoadInto(probe, { actId: 1, cityId: 'alexandria' });
  const before = measure(probe).drawCalls;
  probe.add(new three.Mesh(new three.BoxGeometry(1, 1, 1), new three.MeshStandardMaterial()));
  const after = measure(probe).drawCalls;
  assert.equal(after, before + 1, 'a mesh added to the assembled group has to be counted');
  assert.ok(after > BUDGET.drawCalls, 'and it has to break the budget, or the ratchet is decoration');
});

test('the environment stays inside its draw-call budget', () => {
  assert.ok(
    combat.drawCalls <= BUDGET.drawCalls,
    `${combat.drawCalls} draw calls against a budget of ${BUDGET.drawCalls}: ` +
      'every addition has to be paid for by a merge, not by the frame'
  );
});

test('the environment stays inside its triangle budget', () => {
  assert.ok(
    combat.triangles <= BUDGET.triangles,
    `${combat.triangles} triangles against a budget of ${BUDGET.triangles}`
  );
});

test('the counter itself counts what it says it counts', () => {
  // A counter that returns zeros would pass every budget forever, so it is checked against a scene
  // built here with a known cost: two boxes of 12 triangles each, one of them instanced four times.
  const scene = new three.Group();
  scene.add(new three.Mesh(new three.BoxGeometry(1, 1, 1), new three.MeshBasicMaterial()));
  const instanced = new three.InstancedMesh(new three.BoxGeometry(1, 1, 1), new three.MeshBasicMaterial(), 4);
  scene.add(instanced);
  const measured = measure(scene);
  assert.equal(measured.drawCalls, 2, 'a mesh and an instanced mesh are two draw calls');
  assert.equal(measured.triangles, 12 + 12 * 4, 'instances multiply their geometry');
  assert.equal(measured.materials, 2);
});

test('a hidden mesh costs no draw call', () => {
  const scene = new three.Group();
  const hidden = new three.Mesh(new three.BoxGeometry(1, 1, 1), new three.MeshBasicMaterial());
  hidden.visible = false;
  scene.add(hidden);
  assert.equal(measure(scene).drawCalls, 0);
});
