import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';
import { readSource } from './lib-repo-source.mjs';

const { mod } = await loadTsGraph('../src/game/postFx.ts');
const { postFxFor, vignetteFactor, POST_FX_ENABLED, VIGNETTE_ENABLED, VIGNETTE_FRAGMENT } = mod;

test('the low tier renders exactly what it rendered before this existed', () => {
  const low = postFxFor('low');
  assert.equal(low.enabled, false, 'a phone that cannot afford the pass gets no pass, not a cheaper one');
  assert.equal(low.bloomStrength, 0);
  assert.equal(low.vignette, 0);
});

test('one flag turns the whole thing off without touching code', async () => {
  assert.equal(POST_FX_ENABLED, true, 'on by default');
  const source = await readSource('src/game/postFx.ts');
  assert.match(source, /if \(!POST_FX_ENABLED \|\| tier === 'low'\) return OFF;/, 'the flag is checked in the one place');
});

test('the higher the tier, the more light it spills - and never the other way round', () => {
  const medium = postFxFor('medium');
  const high = postFxFor('high');
  assert.equal(medium.enabled, true);
  assert.equal(high.enabled, true);
  assert.ok(high.bloomStrength > medium.bloomStrength, 'high spills more');
  assert.ok(high.bloomRadius >= medium.bloomRadius);
  assert.ok(high.bloomThreshold <= medium.bloomThreshold, 'high blooms from a lower threshold');
});

test('the vignette is off by default: the pass is bloom only', () => {
  assert.equal(VIGNETTE_ENABLED, false, 'measured and failed the brightness gate - see the comment');
  for (const tier of ['low', 'medium', 'high']) {
    assert.equal(postFxFor(tier).vignette, 0, `${tier} must not darken anything`);
  }
});

test('if the vignette is ever turned on, the middle of the frame is still untouched', () => {
  for (const tier of ['medium', 'high']) {
    const { vignette, vignetteInner } = postFxFor(tier);
    if (vignette === 0) continue;
    assert.ok(vignette > 0, `${tier} has a vignette at all`);
    for (const radius of [0, 0.2, 0.4, vignetteInner]) {
      assert.equal(vignetteFactor(radius, vignette, vignetteInner), 0, `${tier}: radius ${radius} must be untouched`);
    }
    // It has to actually do something at the corner, or it is a no-op dressed as a look.
    assert.ok(vignetteFactor(1, vignette, vignetteInner) > 0.2, `${tier}: the corner fades`);
    // And it must rise monotonically, so there is no ring or band anywhere in the falloff.
    let previous = -1;
    for (let r = 0; r <= 1; r += 0.02) {
      const value = vignetteFactor(r, vignette, vignetteInner);
      assert.ok(value >= previous - 1e-9, `${tier}: the falloff must not go backwards at ${r.toFixed(2)}`);
      previous = value;
    }
  }
});

test('the shader does the same arithmetic as the function', () => {
  assert.match(VIGNETTE_FRAGMENT, /clamp\(\(radius - inner\) \/ max\(1e-6, 1\.0 - inner\), 0\.0, 1\.0\)/);
  assert.match(VIGNETTE_FRAGMENT, /strength \* t \* t \* \(3\.0 - 2\.0 \* t\)/, 'smoothstep, same as the function');
  assert.match(VIGNETTE_FRAGMENT, /colour\.rgb \* \(1\.0 - fade\)/, 'it removes light, it never adds any');
});

test('the engine renders through the chain only when there is one', async () => {
  const engine = await readSource('src/game/GameEngine.ts');
  assert.match(engine, /if \(this\.postFx && this\.postFx\.enabled\) this\.postFx\.composer\.render\(\);\s*else this\.renderer\.render\(this\.scene, this\.camera\);\s*\}/, 'the composer draws the frame when it exists and is switched on');
  assert.match(engine, /else this\.renderer\.render\(this\.scene, this\.camera\);/, 'and the plain renderer when it does not');
  assert.match(engine, /this\.postFx\?\.composer\.dispose\(\);\s*this\.postFx = null;/, 'dropping the tier drops the chain');
  assert.match(engine, /new OutputPass\(\)/, 'tone mapping and colour space come from the OutputPass, or the comparison is against a different curve');
  assert.match(engine, /this\.syncPostFx\(\);/, 'and it is rebuilt on resize and on a tier change');
});

test('bloom is strong enough to be seen, and only from genuinely bright pixels', () => {
  const high = postFxFor('high');
  const medium = postFxFor('medium');
  assert.ok(high.bloomStrength >= 1, `a spill nobody can see is a cost with no benefit: ${high.bloomStrength}`);
  assert.ok(high.bloomThreshold > 1, `the threshold is above 1.0 in linear space, or it selects the top of an LDR frame: ${high.bloomThreshold}`);
  assert.ok(medium.bloomThreshold >= high.bloomThreshold, 'the weaker tier blooms from higher, not lower');
});

test('the pass can be switched off inside a run, and off is the plain frame', async () => {
  const engine = await readSource('src/game/GameEngine.ts');
  assert.match(engine, /setPostFxEnabled\(on: boolean\): void \{\s*if \(this\.postFx\) this\.postFx\.enabled = on;/, 'one method, no rebuild');
  assert.match(engine, /else this\.renderer\.render\(this\.scene, this\.camera\);/, 'off renders the frame the game rendered before the chain existed');
  assert.match(engine, /enabled: this\.postFx\?\.enabled \?\? true/, 'a rebuild keeps what the player chose rather than quietly switching it back on');
});

test('the lights are lights in linear space, and nothing else was raised', async () => {
  const flash = await readSource('src/game/characterMesh.ts');
  assert.match(flash, /color: new THREE\.Color\(\)\.setRGB\(4, 3\.5, 2\.5\)/, 'the flash is above 1.0 in the composer buffer, not a display colour capped at it');
  assert.match(flash, /mat\.emissiveIntensity = isSquadmate \? 0\.3 : visorGlowIntensity/, 'the visor stays behind its own value, at 0.45 until the owner has seen both');
  assert.match(flash, /VISOR_GLOW_DEFAULT = 0\.45/, 'and 0.45 is what ships');
  const street = await readSource('src/game/cityStreet.ts');
  assert.match(street, /emissiveIntensity: 3 \}/, 'the lamp heads clear the threshold');
  assert.doesNotMatch(street, /emissiveIntensity: 1\.25/, 'and the facades were not raised with them');
});

test('every frame goes through one render call, and the bloom shape can be swept in a run', async () => {
  const engine = await readSource('src/game/GameEngine.ts');
  const direct = (engine.match(/this\.renderer\.render\(this\.scene, this\.camera\)/g) || []).length;
  assert.equal(direct, 2, `a direct render outside the composer is a frame the pass never sees (found ${direct})`);
  assert.match(engine, /if \(this\.paused\) \{\s*this\.renderScene\(\);/, 'a paused frame is drawn through the same path - the verifier freezes frames by pausing');
  assert.match(engine, /setBloomRadius\(radius: number\): void \{\s*this\.bloomRadiusOverride = radius;/, 'radius is adjustable at runtime');
  assert.match(engine, /this\.postFx\.bloom\.radius = this\.bloomRadiusOverride \?\? settings\.bloomRadius;/, 'a resize keeps the swept value');
});
