import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// No lib-repo-source helper on this branch yet (it lands with the portability PR): read through
// fileURLToPath and normalise here, which is the pattern the lint will accept.
const readSource = async (relPath) =>
  (await readFile(fileURLToPath(new URL(`../${relPath}`, import.meta.url)), 'utf8')).replace(/\r\n/g, '\n');

/**
 * The generated tiles, checked for the things that make them a material rather than a decal.
 *
 * There is no canvas here, so this cannot look at pixels. What it can check is the mechanism: one
 * texture per kind, shared by every material that asks for it, repeating rather than stretching, and
 * drawn without Math.random - a tile that differs between two loads makes every before/after capture
 * a comparison of two different surfaces.
 */

const fakeContext = () =>
  new Proxy(
    {},
    {
      get(_target, key) {
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
        if (key === 'getImageData') {
          return (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h });
        }
        if (key === 'putImageData') return () => {};
        return () => {};
      },
    }
  );

globalThis.document = {
  createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => fakeContext() }),
};

test('the tile module caches by kind', async () => {
  const { tileTexture, tileCacheSize, TILE_SIZE } = await loadTiles();
  const before = tileCacheSize();
  const first = tileTexture('concrete');
  const second = tileTexture('concrete');
  assert.equal(first, second, 'two asks for the same kind must share one texture object');
  assert.equal(tileCacheSize(), before + 1, 'and only one entry is added');
  tileTexture('metal');
  assert.equal(tileCacheSize(), before + 2, 'a different kind is its own entry');
  assert.equal(TILE_SIZE, 256);
});

test('tiles repeat instead of stretching across the surface', async () => {
  const { tileTexture, tileRepeat } = await loadTiles();
  for (const kind of ['concrete', 'metal']) {
    const texture = tileTexture(kind);
    const [x, y] = tileRepeat(kind);
    assert.ok(x >= 1 && y >= 1);
    assert.ok(x > 1 || y > 1, `${kind} must repeat on at least one axis, or it is a decal`);
    assert.equal(texture.wrapS, 1000, 'RepeatWrapping');
    assert.equal(texture.wrapT, 1000, 'RepeatWrapping');
    assert.deepEqual([texture.repeat.x, texture.repeat.y], [x, y]);
  }
});

test('tiles carry detail, not hue', async () => {
  // three multiplies map by material.color. A tile with a dark base of its own would darken every
  // surface it touches by that base too, so the base has to stay near white and let the colour tint.
  const { tileSpec } = await loadTiles();
  for (const kind of ['concrete', 'metal']) {
    const { base } = tileSpec(kind);
    const channels = base.replace('#', '').match(/../g).map((hex) => parseInt(hex, 16) / 255);
    const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    assert.ok(luminance >= 0.9, `${kind} base ${base} is a tint: the map would darken the surface by it`);
  }
});

test('the road keeps its own texture', async () => {
  // The road already has a generated asphalt texture with tracks and markings. A second asphalt tile
  // here would be an invitation to overwrite it, so the module must not offer one.
  const source = await readSource('src/game/surfaceTiles.ts');
  assert.doesNotMatch(source, /^\s*asphalt: \{/m, 'no asphalt tile: the road already has one');
});

test('the generator is deterministic', async () => {
  const source = await readSource('src/game/surfaceTiles.ts');
  assert.doesNotMatch(source, /Math\.random/, 'a tile that changes per load makes every capture a new surface');
  assert.match(source, /let seed = 0x9e3779b9;/, 'the generator seeds itself');
});

test('the flat surfaces use a tile', async () => {
  const source = await readSource('src/game/environment.ts');
  assert.match(source, /map: tileTexture\('concrete'\)/, 'the sidewalk and the apron are the surfaces that were flat');
  assert.match(source, /map: tileTexture\('metal'\)/, 'and the painted steel');
});

async function loadTiles() {
  const { pathToFileURL } = await import('node:url');
  const { createRequire } = await import('node:module');
  const require = createRequire(new URL('../package.json', import.meta.url));
  const { readFile } = await import('node:fs/promises');
  const ts = (await import('typescript')).default;
  const file = fileURLToPath(new URL('../src/game/surfaceTiles.ts', import.meta.url));
  let out = ts.transpileModule(await readFile(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const threeUrl = pathToFileURL(require.resolve('three')).href;
  out = out.split(`from 'three'`).join(`from "${threeUrl}"`);
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}
