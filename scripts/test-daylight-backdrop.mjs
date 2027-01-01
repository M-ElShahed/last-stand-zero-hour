import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';
import { readSource } from './lib-repo-source.mjs';

const { mod } = await loadTsGraph('../src/game/cityLook.ts');
const { CITY_LOOKS, DAYLIGHT_BACKDROP, daylightBackdropHex } = mod;

const lum = (hex) => 0.2126 * ((hex >> 16) & 0xff) + 0.7152 * ((hex >> 8) & 0xff) + 0.0722 * (hex & 0xff);
const blue = (hex) => hex & 0xff;
const red = (hex) => (hex >> 16) & 0xff;

test('a night city keeps its sky exactly as it was', () => {
  for (const [id, look] of Object.entries(CITY_LOOKS)) {
    if (!look.dark) continue;
    assert.equal(daylightBackdropHex(look.skyHex, true), look.skyHex, `${id}: night sky must not move`);
    assert.equal(daylightBackdropHex(look.fogHex, true), look.fogHex, `${id}: night fog must not move`);
  }
});

test('a daylight backdrop gets brighter, not darker - which is the whole constraint', () => {
  for (const [id, look] of Object.entries(CITY_LOOKS)) {
    if (look.dark) continue;
    const sky = daylightBackdropHex(look.skyHex, false);
    const fog = daylightBackdropHex(look.fogHex, false);
    assert.ok(lum(sky) >= lum(look.skyHex), `${id}: sky went darker (${lum(look.skyHex).toFixed(1)} -> ${lum(sky).toFixed(1)})`);
    assert.ok(lum(fog) >= lum(look.fogHex), `${id}: fog went darker`);
  }
});

test('and cooler: the blue end moves more than the red end', () => {
  for (const [id, look] of Object.entries(CITY_LOOKS)) {
    if (look.dark) continue;
    const sky = daylightBackdropHex(look.skyHex, false);
    const dRed = red(sky) - red(look.skyHex);
    const dBlue = blue(sky) - blue(look.skyHex);
    assert.ok(dBlue > dRed, `${id}: sky did not cool (red ${dRed}, blue ${dBlue})`);
  }
});

test('a mix of zero is the city exactly as it was, so there is one number to revert', () => {
  for (const look of Object.values(CITY_LOOKS)) {
    assert.equal(daylightBackdropHex(look.skyHex, look.dark, 0), look.skyHex);
  }
});

test('the nudge is a nudge, not a repaint', () => {
  assert.ok(DAYLIGHT_BACKDROP.blueLift > 0 && DAYLIGHT_BACKDROP.blueLift <= 40, 'blue lifts, but not to white');
  assert.ok(DAYLIGHT_BACKDROP.redScale < 1, 'red comes down');
  assert.ok(DAYLIGHT_BACKDROP.redLift < DAYLIGHT_BACKDROP.blueLift, 'and it lifts less than blue');
});

test('the engine applies it to the background and the fog, not to the lights', async () => {
  const engine = await readSource('src/game/GameEngine.ts');
  assert.match(engine, /new THREE\.Color\(daylightBackdropHex\(look\.skyHex, look\.dark\)\)/);
  assert.match(engine, /new THREE\.FogExp2\(\s*daylightBackdropHex\(look\.fogHex, look\.dark\)/, 'the haze cools with the sky');
});
