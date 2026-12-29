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
const { LABEL_CHAR_W, TAP_TARGET_PX, labelFor, neighbourOf, parseViewBox, placeCityLabels, tapRadiusFor, tapTargetPx, viewBoxFor, zoomBand } = await import(
  '../src/shared/map/zoom.ts'
);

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

test('the band is centred on the cities inside it, not on the region', () => {
  // The surviving mutation from the second review: centring on the region instead of the cities
  // passed every other test. A region whose cities sit off to one side tells the two apart.
  const regionViewBox = '0 0 200 200';
  const offCentre = [
    { x: 120, y: 10 },
    { x: 120, y: 40 },
    { x: 120, y: 60 },
  ];
  const band = zoomBand(regionViewBox, 'north', offCentre);
  assert.ok(band, 'the band must resolve');
  const centre = band.left + band.width / 2;
  assert.equal(centre, 120, 'the band centre must land on the centroid of its cities');
  assert.notEqual(centre, 100, 'a region-centred band would sit at the middle of the region');
  for (const city of offCentre) {
    assert.ok(
      city.x >= band.left && city.x <= band.left + band.width,
      `city at x=${city.x} must be inside the band it centred`
    );
  }

  // Moving the cities moves the band; a region-centred window would not budge.
  const shifted = zoomBand(regionViewBox, 'north', offCentre.map((city) => ({ ...city, x: city.x - 40 })));
  assert.ok(shifted, 'the shifted band must resolve');
  assert.equal(shifted.left + shifted.width / 2, 80, 'the band follows its cities');

  // Clamping still keeps the band inside the region when the centroid is near an edge.
  const edge = zoomBand(regionViewBox, 'north', [{ x: 5, y: 20 }]);
  assert.ok(edge.left >= 0 && edge.left + edge.width <= 200, 'the band must stay inside the region');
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

test('the selected city is named without covering a neighbour\'s checkpoint', () => {
  // Zaki's finding: at North zoom, Cairo's label was placed under Alexandria's dot and the dot
  // painted over it, so the selected checkpoint looked unnamed.
  const radius = (city) => (city.isBoss ? 10 : 8.4);
  const band = zoomBand(africa.viewBox, 'north', cities);
  assert.ok(band, 'the north band must resolve');
  const inBand = new Set(
    cities.filter((city) => city.y >= band.top && city.y <= band.bottom).map((city) => city.id)
  );
  const slots = placeCityLabels(
    cities,
    radius,
    'cairo',
    (city) => city.shortEn,
    inBand,
    band.left + band.width / 2,
    { left: band.left + 1, right: band.left + band.width - 1 },
    { top: band.top - band.height * 0.3, bottom: band.bottom + band.height * 0.3 },
    LABEL_CHAR_W,
    false
  );
  const cairo = slots.get('cairo');
  assert.ok(cairo, 'the selected city must always be named');
  const alexandria = cities.find((city) => city.id === 'alexandria');
  assert.ok(alexandria, 'Alexandria must be in the data');
  const r = radius(alexandria);
  const dot = { x: alexandria.x - r, y: alexandria.y - r, w: r * 2, h: r * 2 };
  const hit = !(
    cairo.box.x + cairo.box.w <= dot.x ||
    dot.x + dot.w <= cairo.box.x ||
    cairo.box.y + cairo.box.h <= dot.y ||
    dot.y + dot.h <= cairo.box.y
  );
  assert.equal(hit, false, 'the selected label must not sit on a neighbouring checkpoint');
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

/**
 * The tap target is the one thing a test could not see: it is invisible, so nothing on screen shows
 * when it shrinks. On a tall, narrow panel the height is the limiting side of preserveAspectRatio,
 * and a width-only scale thinks the map is larger than it is, so the 44px target silently became
 * about 37px. This states the rule in CSS pixels, on the panel shape that broke it.
 */
test('the tap target is 44px on screen on a tall, narrow panel, not just on a wide one', () => {
  const vb = parseViewBox(africa.viewBox);
  assert.ok(vb, 'the region viewBox must parse');
  // 390x411 is the map panel measured in Arabic at 390x844 - taller than it is wide.
  const panel = { w: 390, h: 411 };
  const scale = Math.min(panel.w / vb.w, panel.h / vb.h);
  const radius = tapRadiusFor(panel.w, panel.h, vb.w, vb.h);
  assert.ok(Number.isFinite(radius) && radius > 0, 'the radius must be a positive number');
  assert.ok(
    Math.abs(tapTargetPx(radius, scale) - TAP_TARGET_PX) < 0.01,
    `the target must measure ${TAP_TARGET_PX}px, measured ${tapTargetPx(radius, scale).toFixed(2)}`
  );

  // The width alone is the mistake this guards. The buggy code assumed the map was wider than it
  // is, so it drew a smaller circle, and the target a player touched was 44 * scale / widthScale.
  const widthOnlyScale = panel.w / vb.w;
  const buggyRadius = TAP_TARGET_PX / 2 / widthOnlyScale;
  const buggyTarget = tapTargetPx(buggyRadius, scale);
  assert.ok(
    buggyTarget < TAP_TARGET_PX - 1,
    `a width-only scale must under-size the target on a tall panel (it gave ${buggyTarget.toFixed(2)}px), or this test guards nothing`
  );
});

test('the tap radius stays finite before the first measurement', () => {
  const r = tapRadiusFor(0, 0, 220, 270);
  assert.ok(Number.isFinite(r) && r > 0, 'an unmeasured panel must still give a usable radius');
  assert.equal(tapRadiusFor(0, 0, 220, 270), TAP_TARGET_PX / 2, 'one map unit is one pixel until measured');
});

test('the map component asks zoom.ts for the tap radius instead of computing it inline', async () => {
  const source = await readFile(new URL('../src/shared/map/WorldMap.tsx', import.meta.url), 'utf8');
  assert.ok(/tapRadiusFor\(/.test(source), 'the tap circle must use tapRadiusFor');
  assert.equal(/pxPerUnit/.test(source), false, 'the scale maths must live in zoom.ts, not inline');
});
