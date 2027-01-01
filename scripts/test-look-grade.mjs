import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';
import { readSource } from './lib-repo-source.mjs';

const { mod } = await loadTsGraph('../src/game/cityLook.ts');
const { CITY_LOOKS, LOOK_GRADE, gradeCityLook, applyCityLook } = mod;

test('the grade takes the fill down and the key up, in every city', () => {
  assert.ok(LOOK_GRADE.ambient < 1 && LOOK_GRADE.hemi < 1, 'the fill that lifts the road comes down');
  assert.ok(LOOK_GRADE.key > 1, 'the sun goes up so bodies still get shaped');
  assert.ok(LOOK_GRADE.exposure < 1, 'and exposure comes down so the raised key does not clip the sky');
  for (const [id, look] of Object.entries(CITY_LOOKS)) {
    const g = gradeCityLook(look);
    assert.ok(g.ambient.intensity < look.ambient.intensity, `${id}: ambient was not graded`);
    assert.ok(g.hemi.intensity < look.hemi.intensity, `${id}: hemisphere was not graded`);
    assert.ok(g.key.intensity > look.key.intensity, `${id}: key was not graded`);
    assert.ok(g.exposure < look.exposure, `${id}: exposure was not graded`);
  }
});

test('grading keeps each city its own city', () => {
  const ids = Object.keys(CITY_LOOKS);
  const rigs = ids.map((id) => {
    const g = gradeCityLook(CITY_LOOKS[id]);
    return `${g.ambient.intensity}/${g.hemi.intensity}/${g.key.intensity}/${g.exposure}`;
  });
  assert.equal(new Set(rigs).size, rigs.length, 'grading must not collapse two cities onto the same rig');
  const dark = gradeCityLook(CITY_LOOKS.cairo);
  assert.ok(dark.key.intensity < gradeCityLook(CITY_LOOKS.alexandria).key.intensity, 'night stays darker than morning');
});

test('the grade does not touch colour, fog or weather', () => {
  const look = CITY_LOOKS.nairobi;
  const g = gradeCityLook(look);
  assert.equal(g.skyHex, look.skyHex);
  assert.equal(g.fogHex, look.fogHex);
  assert.equal(g.fogDensity, look.fogDensity);
  assert.equal(g.weather, look.weather);
  assert.equal(g.ambient.color, look.ambient.color);
  assert.deepEqual(g.key.position, look.key.position, 'a grade is intensity, not direction');
});

test('the engine applies the graded look, not the raw one', async () => {
  const source = await readSource('src/game/cityLook.ts');
  assert.match(source, /const graded = look \? gradeCityLook\(look\) : null;/, 'applyCityLook has to grade what it writes');
  assert.match(source, /rig\.renderer\.toneMappingExposure = graded \? graded\.exposure/);
  assert.match(source, /writeLight\(rig\.sun, graded\.key\)/);
  assert.ok(!/writeLight\(rig\.sun, look\.key\)/.test(source), 'the raw key must not reach the renderer');
  assert.equal(typeof applyCityLook, 'function');
});

test('the roads the hero stands on come down in value, not the whole frame', async () => {
  const env = await readSource('src/game/environment.ts');
  const street = await readSource('src/game/cityStreet.ts');
  assert.match(env, /const roadMat = new THREE\.MeshStandardMaterial\(\{\s*map: colorMap,\s*\/\/[^]*?color: 0x8e8e8e,/, 'the lobby road is darkened by its own material');
  assert.match(street, /color: 0x848484,/, 'and so is the combat road');
  assert.match(street, /roughness: Math\.min\(spec\.road\.roughness, 0\.62\)/, 'with a roughness that takes a specular streak');
});
