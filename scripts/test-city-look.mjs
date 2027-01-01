import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'vite';

/**
 * Fifteen cities, held by what they have to do rather than by their numbers: no two alike, most of them in
 * daylight, a zombie visible where it walks in, a street that costs less than the one it replaced, and
 * nothing of a city left on the lights afterwards. How they look is for a person with a phone.
 */

// Bundled together, so the engine-side modules and this file share one copy of three.
const root = fileURLToPath(new URL('..', import.meta.url));
const dir = await mkdtemp(path.join(root, 'node_modules', '.city-test-'));
await writeFile(
  path.join(dir, 'entry.ts'),
  `export * from '../../src/game/cityLook';
export { STREETS } from '../../src/game/cityStreetSpec';
export { createCityWeather } from '../../src/game/cityWeather';
export { CITIES } from '../../src/game/cities';
export { KEY_LIGHT, FILL_LIGHT, TONE, rimPlacementWorks } from '../../src/game/renderLook';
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

const looks = m.CITIES.map((c) => ({ id: c.id, look: m.cityLookFor(c.id), street: m.STREETS[c.id] }));
const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const css = (text) => parseInt(text.slice(1), 16);
const apart = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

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

test('every city has a look and a street, and an endless run has neither', () => {
  assert.equal(looks.length, 15);
  for (const { id, look, street } of looks) assert.ok(look && street, id);
  assert.equal(m.cityLookFor(undefined), null);
  assert.equal(m.cityLookFor(null), null);
});

test('most cities are fought in daylight', () => {
  const dark = looks.filter((c) => c.look.dark).map((c) => c.id);
  assert.deepEqual(dark, ['cairo', 'luanda', 'johannesburg']);
});

test('no two cities look alike', () => {
  for (const a of looks) {
    for (const b of looks) {
      if (a.id >= b.id) continue;
      // Air, ground and roadside: at least one has to be plainly different, or two have to be.
      const air = apart(a.look.fogHex, b.look.fogHex);
      const ground = apart(css(a.street.road.base), css(b.street.road.base));
      const sides = [a.street.left, a.street.right].join() !== [b.street.left, b.street.right].join() ? 40 : 0;
      const tree = a.street.trees?.kind !== b.street.trees?.kind ? 25 : 0;
      assert.ok(air + ground + sides + tree >= 90, `${a.id} and ${b.id} could be taken for each other`);
    }
  }
});

test('the signs name their own city and no two streets share a set', () => {
  assert.equal(new Set(looks.map((c) => c.street.signs.join())).size, 15);
  for (const { id, street } of looks) assert.equal(street.signs.length, 4, id);
});

test('light still has a direction in every city', () => {
  for (const { id, look } of looks) {
    assert.ok(look.key.intensity > look.ambient.intensity + look.hemi.intensity, `${id}: ambient light flattens it`);
    assert.ok(m.rimPlacementWorks(look.rim), `${id}: the rim is what draws a body off the road behind it`);
    assert.equal(Boolean(look.torch), look.dark, `${id}: a torch in the dark, and only there`);
  }
});

test('a zombie can be seen where it walks in, in every weather', () => {
  // Zombies spawn about 33 units ahead of the hero and the camera is about 11 behind him. The low tier
  // thickens the fog by a quarter, so that is the case that has to hold.
  for (const { id, look } of looks) {
    assert.ok(m.visibilityAt(look.fogDensity * 1.25, 44) >= 0.25, `${id}: the fog hides a spawn`);
    if (look.torch) assert.ok(look.torch.distance >= 33, `${id}: the torch has to reach the spawn`);
  }
});

test('leaving a city puts back everything only a city changes', () => {
  for (const { id, look } of looks) {
    const rig = fakeRig();
    m.applyCityLook(rig, look, m.KEY_LIGHT);
    assert.equal(rig.fill.visible, !look.torch, `${id}: the torch takes the place of the fill`);
    assert.equal(rig.sun.hex, look.key.color);
    // Daylight cities get their key rotated off the camera axis; night cities keep it exactly. See
    // sideKeyFor - the intensity, colour and elevation are unchanged either way.
    assert.deepEqual(rig.sun.at, look.dark ? look.key.position : m.sideKeyFor(look.key).position, `${id}: sun position`);
    m.applyCityLook(rig, null, m.KEY_LIGHT);
    assert.equal(rig.fill.visible, true);
    assert.equal(rig.fill.hex, m.FILL_LIGHT.color);
    assert.equal(rig.fill.intensity, m.FILL_LIGHT.intensity);
    assert.deepEqual(rig.fill.at, m.FILL_LIGHT.position);
    assert.deepEqual(rig.sun.at, m.KEY_LIGHT.position);
    assert.equal(rig.scene.environmentIntensity, 1);
    assert.equal(rig.renderer.toneMappingExposure, m.TONE.exposure);
  }
});

test('a run enters its city, and the lobby stands in the city picked next', async () => {
  const engine = await readFile(path.join(root, 'src/game/GameEngine.ts'), 'utf8');
  assert.match(engine, /this\.streetCity = activeCity\?\.id \?\? params\.place;\s*this\.applyCity\(this\.streetCity \?\? null\)/);
  const lobby = engine.slice(engine.indexOf('public enterLobby()'), engine.indexOf('public setAttachments('));
  assert.match(lobby, /this\.applyCity\(this\.lobbyCity\)/);
  assert.match(lobby, /this\.lobbyStreet\.show\(this\.lobbyCity\)/);
});

const measure = (cityId) => {
  const group = new m.THREE.Group();
  const { segments } = m.assembleRoadInto(group, { actId: 1, cityId });
  let calls = 0;
  let triangles = 0;
  group.traverse((n) => {
    if (!n.isMesh) return;
    calls += 1;
    triangles += (n.geometry.index ?? n.geometry.getAttribute('position')).count / 3;
  });
  return { calls, triangles, segments };
};

test('every city street costs less than the road it replaced', () => {
  // The old street was 105 draw calls. Submissions are what a phone pays for; the triangle ceiling is
  // there so that a tree cannot quietly become a forest.
  for (const { id } of looks) {
    const { calls, triangles } = measure(id);
    console.log(`${id}: ${calls} draw calls, ${triangles} triangles`);
    assert.ok(calls <= 60, `${id}: ${calls} draw calls`);
    assert.ok(triangles <= 40_000, `${id}: ${triangles} triangles`);
  }
});

test('every street keeps the shape the engine drives', () => {
  for (const { id } of looks) {
    const { segments } = measure(id);
    assert.deepEqual(segments.map((s) => s.position.z), [12, -12, -36, -60], id);
    const overheads = segments.map((s) => s.getObjectByName('overhead')).filter(Boolean);
    assert.equal(overheads.length, 2, id);
    for (const o of overheads) assert.equal(o.children.length, 2, `${id}: the sign and its beam hide together`);
  }
});

test('weather is one draw call and never drifts away', () => {
  for (const kind of new Set(looks.map((c) => c.look.weather).filter(Boolean))) {
    const weather = m.createCityWeather(kind);
    assert.equal(weather.object.children.length, 0, kind);
    for (let i = 0; i < 6000; i++) weather.update(1 / 30);
    assert.ok(weather.object.position.length() <= 25, `${kind} has left the road`);
    weather.dispose();
  }
});
