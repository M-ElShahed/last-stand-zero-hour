import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'vite';

/**
 * The night look, held by what it has to do rather than by its numbers: the frame is dark but still has a
 * direction, a zombie can be seen coming, only the cities that asked for a night get one, and nothing of
 * it is left on the lights afterwards. How it looks is for a person with a phone; this cannot see it.
 */

// Bundled together, so the engine-side modules and this file share one copy of three.
const root = fileURLToPath(new URL('..', import.meta.url));
const dir = await mkdtemp(path.join(root, 'node_modules', '.night-test-'));
await writeFile(
  path.join(dir, 'entry.ts'),
  `export * from '../../src/game/nightLook';
export { CITIES } from '../../src/game/cities';
export { KEY_LIGHT, FILL_LIGHT, TONE, keyIsCool, rimPlacementWorks } from '../../src/game/renderLook';
export { assembleRoadInto } from '../../src/game/combatEnvironment';
export * as THREE from 'three';`
);
await build({
  configFile: false,
  root,
  logLevel: 'error',
  build: {
    outDir: dir,
    emptyOutDir: false,
    minify: false,
    copyPublicDir: false,
    lib: { entry: path.join(dir, 'entry.ts'), formats: ['es'], fileName: () => 'bundle.mjs' },
  },
});

const context = new Proxy({}, {
  get(_t, key) {
    if (String(key).startsWith('create')) return () => ({ addColorStop() {} });
    if (key === 'measureText') return () => ({ width: 10 });
    if (key === 'getImageData') return (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
    return () => {};
  },
});
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => context, addEventListener() {} }),
};
globalThis.window ??= { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };

const m = await import(new URL(`file:///${path.join(dir, 'bundle.mjs').replace(/\\/g, '/').replace(/^\//, '')}`).href);
test.after(() => rm(dir, { recursive: true, force: true }));

const night = m.nightLookFor('cairo');

function fakeRig() {
  const light = () => {
    const l = { intensity: 0.123, visible: true, hex: 0, at: null };
    l.color = { setHex: (h) => { l.hex = h; } };
    l.groundColor = { setHex() {} };
    l.position = { set: (...p) => { l.at = p; } };
    return l;
  };
  return {
    ambient: light(), hemi: light(), sun: light(), fill: light(), rim: light(),
    scene: { environmentIntensity: 1 }, renderer: { toneMappingExposure: 0 },
  };
}

test('Cairo is the only city at night, and a run without a city stays in daylight', () => {
  assert.deepEqual(m.CITIES.filter((c) => m.nightLookFor(c.id)).map((c) => c.id), ['cairo']);
  assert.equal(m.nightLookFor(undefined), null);
  assert.equal(m.nightLookFor(null), null);
});

test('the night is darker than the day and still has a direction', () => {
  assert.ok(night.moon.intensity < m.KEY_LIGHT.intensity / 2);
  assert.ok(night.moon.intensity > night.ambient.intensity + night.hemi.intensity, 'ambient light would flatten it');
  assert.ok(m.keyIsCool(night.moon), 'the moon is cool, so the lamps are the warm thing in the frame');
  assert.ok(m.rimPlacementWorks(night.rim), 'the rim is what draws a dark body on a dark road');
});

test('a zombie can be seen where it walks in', () => {
  // Zombies spawn about 33 units ahead of the hero and the camera is about 11 behind him. The low tier
  // thickens the fog by a quarter, so that is the case that has to hold.
  assert.ok(m.visibilityAt(night.fogDensity * 1.25, 44) >= 0.25, 'the fog hides a spawn');
  assert.ok(night.torch.distance >= 33, 'the torch has to reach the spawn');
});

test('leaving a night puts back everything only a night changes', () => {
  const rig = fakeRig();
  m.applyNightTo(rig, night, m.KEY_LIGHT);
  assert.equal(rig.fill.visible, false, 'the torch takes the place of the fill, so the light count holds');
  assert.equal(rig.sun.intensity, night.moon.intensity);
  assert.deepEqual(rig.sun.at, night.moon.position);
  m.applyNightTo(rig, null, m.KEY_LIGHT);
  assert.equal(rig.fill.visible, true);
  assert.equal(rig.fill.intensity, m.FILL_LIGHT.intensity);
  assert.deepEqual(rig.sun.at, m.KEY_LIGHT.position);
  assert.equal(rig.scene.environmentIntensity, 1);
  assert.equal(rig.renderer.toneMappingExposure, m.TONE.exposure);
});

test('the engine enters the night on a run and leaves it for the lobby', async () => {
  const engine = await readFile(path.join(root, 'src/game/GameEngine.ts'), 'utf8');
  assert.match(engine, /this\.applyNight\(nightLookFor\(activeCity\?\.id\)\)/);
  const lobby = engine.slice(engine.indexOf('public enterLobby()'), engine.indexOf('public setAttachments('));
  assert.match(lobby, /this\.applyNight\(null\)/);
});

const count = (cityId) => {
  const group = new m.THREE.Group();
  const { segments } = m.assembleRoadInto(group, { actId: 1, cityId });
  let calls = 0;
  group.traverse((n) => { if (n.isMesh) calls += 1; });
  return { calls, segments };
};

test('the night street costs less than the daylight one', () => {
  const dark = count('cairo');
  const day = count('alexandria');
  console.log(`night street: ${dark.calls} draw calls, daylight street: ${day.calls}`);
  assert.ok(dark.calls <= 50, `${dark.calls} draw calls`);
  assert.ok(day.calls <= 105, `${day.calls} draw calls: the daylight ratchet, which Cairo no longer holds`);
});

test('the night street keeps the shape the engine drives', () => {
  const { segments } = count('cairo');
  assert.equal(segments.length, 4);
  assert.deepEqual(segments.map((s) => s.position.z), [12, -12, -36, -60]);
  const overheads = segments.map((s) => s.getObjectByName('overhead')).filter(Boolean);
  assert.equal(overheads.length, 2);
  for (const o of overheads) assert.equal(o.children.length, 2, 'the sign and its beam hide together');
});
