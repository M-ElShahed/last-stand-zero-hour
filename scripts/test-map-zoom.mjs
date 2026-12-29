import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
/**
 * worldData imports `../../game/cities` without an extension, which Node's type stripping does not
 * resolve. Transpile the two files and point the specifier at the loaded copy, the way the other
 * suites load TypeScript.
 */
async function loadWorldRegions() {
  const { default: ts } = await import('typescript');
  const compile = (source) =>
    ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
  const citiesUrl = `data:text/javascript;base64,${Buffer.from(
    compile(await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8'))
  ).toString('base64')}`;
  const world = compile(await readFile(new URL('../src/shared/map/worldData.ts', import.meta.url), 'utf8'))
    .replace(/from '\.\.\/\.\.\/game\/cities'/, `from ${JSON.stringify(citiesUrl)}`);
  return import(`data:text/javascript;base64,${Buffer.from(world).toString('base64')}`);
}
const { DEFAULT_WORLD_REGIONS } = await loadWorldRegions();

/**
 * Three things the render found and no test covered: a zoom that pans instead of magnifying, a
 * label drawn wider than the space reserved for it, and arrows that step somewhere other than the
 * neighbouring city. Each is checked against the real module the map uses.
 */
const { labelFor, neighbourOf, parseViewBox, viewBoxFor, zoomBand } = await import('../src/shared/map/zoom.ts');

const africa = DEFAULT_WORLD_REGIONS.find((region) => region.id === 'africa');
const cities = [...africa.cities].sort((a, b) => a.order - b.order);
const regionBox = parseViewBox(africa.viewBox);

test('every zoom level is narrower and shorter than the region, so zoom magnifies', () => {
  assert.ok(regionBox, 'the region viewBox must parse');
  for (const part of ['north', 'center', 'south']) {
    const box = parseViewBox(viewBoxFor(africa.viewBox, part, cities));
    assert.ok(box, `${part} must produce a viewBox`);
    assert.ok(box.w < regionBox.w, `${part} must be narrower than the region (${box.w} !< ${regionBox.w})`);
    assert.ok(box.h < regionBox.h, `${part} must be shorter than the region (${box.h} !< ${regionBox.h})`);
    // Magnification is the ratio of the visible width to the region's width.
    assert.ok(box.w <= regionBox.w * 0.7, `${part} must actually magnify, not pan`);
    assert.ok(box.x >= regionBox.x - 0.001, `${part} must not slide off the region`);
    assert.ok(box.x + box.w <= regionBox.x + regionBox.w + 0.001, `${part} must stay inside the region`);
  }
  assert.equal(viewBoxFor(africa.viewBox, 'all', cities), africa.viewBox, 'the overview is the region');
});

test('each zoom level frames a different band', () => {
  const tops = ['north', 'center', 'south'].map((part) => parseViewBox(viewBoxFor(africa.viewBox, part, cities)).y);
  assert.equal(new Set(tops.map((t) => t.toFixed(3))).size, 3, 'the three levels must not share a band');
  assert.ok(tops[0] < tops[1] && tops[1] < tops[2], 'north, center, south must run down the map');
});

test('every drawn label is the short form of the city it belongs to', () => {
  for (const city of cities) {
    assert.equal(labelFor(city, false), city.shortEn, `${city.id} must label as its English short name`);
    assert.equal(labelFor(city, true), city.shortAr, `${city.id} must label as its Arabic short name`);
    // The short form has to be recognisable as the same place: it starts like the title (Joburg /
    // Johannesburg) and is short enough to sit beside a neighbour on the map.
    assert.equal(
      city.shortEn.slice(0, 2).toLowerCase(),
      city.nameEn.slice(0, 2).toLowerCase(),
      `${city.id}: "${city.shortEn}" must start like "${city.nameEn}"`
    );
    assert.ok(city.shortEn.length <= 13, `${city.id}: "${city.shortEn}" is too long for a map label`);
    assert.ok(city.shortEn.length < city.nameEn.length, `${city.id}: the label must be shorter than the title`);
  }
});

test('the arrows step to the neighbouring city, and stop at the ends', () => {
  assert.equal(neighbourOf(cities, 'cairo', 1)?.id, 'alexandria', 'next from the first city');
  assert.equal(neighbourOf(cities, 'cairo', -1), null, 'there is nothing before the first city');
  assert.equal(neighbourOf(cities, 'cape_town', 1), null, 'there is nothing after the last city');
  assert.equal(neighbourOf(cities, 'cape_town', -1)?.id, 'luanda', 'previous from the last city');
  assert.equal(neighbourOf(cities, 'khartoum', 1)?.stageNumber, 4, 'the step follows the route order');
  assert.equal(neighbourOf(cities, null, 1), null, 'no selection steps nowhere');
  assert.equal(neighbourOf(cities, 'not-a-city', 1), null, 'an unknown id steps nowhere');
});

test('the map component routes its arrows and labels through those functions', async () => {
  const source = await readFile(new URL('../src/shared/map/WorldMap.tsx', import.meta.url), 'utf8');
  assert.ok(/neighbourOf\(/.test(source), 'the arrows must use neighbourOf');
  assert.ok(/labelFor\(/.test(source), 'the label must use labelFor');
  assert.ok(/viewBoxFor\(/.test(source), 'the viewBox must use viewBoxFor');
  assert.equal(/sliceBandY\(/.test(source), false, 'the zoom maths must live in zoom.ts, not inline');
});
