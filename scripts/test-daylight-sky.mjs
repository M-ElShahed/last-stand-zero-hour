import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { CITIES } = await import('../src/game/cities.ts');
const { hexToHsl, liftForDaylight, luminance, daylightSkyHex, daylightSkylineHex, daylightCssColor } = await import(
  '../src/game/daylight.ts'
);
const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
const env = await readFile(new URL('../src/game/environment.ts', import.meta.url), 'utf8');

const hueGap = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

test('no city keeps a night sky under the daylight rig', () => {
  for (const city of CITIES) {
    const day = daylightSkyHex(city.skyHex);
    assert.ok(
      luminance(day) >= luminance(city.skyHex) * 1.8,
      `${city.id}: ${day.toString(16)} is not meaningfully lighter than ${city.skyHex.toString(16)}`
    );
    assert.ok(luminance(day) >= 0.12, `${city.id}: ${day.toString(16)} is still a dark sky`);
  }
});

test('the lift keeps each city recognisable', () => {
  for (const city of CITIES) {
    const before = hexToHsl(city.skyHex);
    const after = hexToHsl(daylightSkyHex(city.skyHex));
    assert.ok(hueGap(before.h, after.h) <= 12, `${city.id}: hue moved ${hueGap(before.h, after.h).toFixed(1)} degrees`);
    assert.ok(after.l > before.l, `${city.id}: lightness did not rise`);
  }
});

test('a skyline silhouette is concrete, not black', () => {
  const silhouette = daylightSkylineHex(0x29222b);
  assert.ok(luminance(silhouette) >= 0.03, 'a black cut-out under a midday sun reads as a hole');
  assert.ok(luminance(silhouette) < luminance(daylightSkyHex(0x3b4860)), 'the silhouette must stay darker than the sky');
});

test('the engine and the sky gradient both go through the lift', () => {
  assert.match(engine, /daylightSkyHex\(activeCity \? activeCity\.skyHex/, 'the scene background must be lifted');
  assert.match(env, /daylightCssColor\(cityTheme\.skyTop\)/, 'the sky gradient top must be lifted');
  assert.match(env, /daylightCssColor\(cityTheme\.skyHorizon\)/, 'the sky gradient horizon must be lifted');
  assert.match(env, /daylightCssColor\(\s*actId === 1 \? '#29222b'/, 'the skyline silhouette must be lifted');
});

test('the lift is a lift, not a wash: an unparseable colour is returned untouched', () => {
  assert.equal(daylightCssColor('rgba(1,2,3,0.5)'), 'rgba(1,2,3,0.5)');
  assert.equal(liftForDaylight(0xffffff), 0xffffff, 'white cannot be lifted further');
});
