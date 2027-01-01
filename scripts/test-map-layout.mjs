import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
/**
 * worldData imports `../../game/cities` without an extension, which Node's type stripping does not
 * resolve. Transpile the two files and point the specifier at the loaded copy, the way the other
 * suites load TypeScript.
 */
async function loadMap() {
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
const { CAMPAIGN_MAP: cities, MAP_SIZE } = await loadMap();
const { LABEL_FONT, TAP_TARGET_PX, labelFor, labelPoint, labelWidth, neighbourOf, nodeRadius, routePath, tapRadiusFor, tapTargetPx } =
  await import('../src/shared/map/mapMath.ts');

const box = (x, y, w, h) => ({ left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 });
const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('the road never crosses itself, so the next city is always next door', () => {
  // The old order went from Nairobi to Johannesburg and back to Kampala, over its own line.
  const side = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  for (let i = 0; i + 1 < cities.length; i += 1) {
    for (let j = i + 2; j + 1 < cities.length; j += 1) {
      const [a, b, c, d] = [cities[i], cities[i + 1], cities[j], cities[j + 1]];
      const crosses = side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
      assert.equal(crosses, false, `${a.id}-${b.id} crosses ${c.id}-${d.id}`);
    }
  }
  assert.equal(routePath(cities).match(/C/g).length, 14, 'one stretch of road between each two cities');
  assert.equal(routePath(cities.slice(0, 1)), '', 'one open city has no road yet');
});

test('every city is named, and no name touches another name, a checkpoint or the edge', () => {
  for (const isAr of [false, true]) {
    const names = cities.map((city) => {
      const text = labelFor(city, isAr);
      const at = labelPoint(city, labelWidth(text, isAr));
      return { id: city.id, text, box: box(at.x, at.y, labelWidth(text, isAr), LABEL_FONT) };
    });
    for (const name of names) {
      assert.ok(name.text.length > 0, `${name.id} has no name`);
      assert.ok(name.box.left >= 2 && name.box.right <= MAP_SIZE.w - 2, `${name.text} runs off the map`);
      for (const other of names) {
        if (other !== name) assert.equal(meet(name.box, other.box), false, `${name.text} touches ${other.text}`);
      }
      for (const city of cities) {
        const r = nodeRadius(city);
        assert.equal(meet(name.box, box(city.x, city.y, r * 2, r * 2)), false, `${name.text} covers ${city.id}`);
      }
    }
  }
});

test('two cities are never closer than a thumb', () => {
  // 312px is the map's width on a 390px phone.
  const scale = 312 / MAP_SIZE.w;
  for (const a of cities) {
    for (const b of cities) {
      if (a.order >= b.order) continue;
      const apart = Math.hypot(a.x - b.x, a.y - b.y) * scale;
      assert.ok(apart >= 36, `${a.id} and ${b.id} are ${apart.toFixed(0)}px apart`);
    }
  }
});

test('the arrows step to the neighbouring city, and stop at the ends', () => {
  assert.equal(neighbourOf(cities, 'cairo', 1)?.id, 'alexandria', 'next from the first city');
  assert.equal(neighbourOf(cities, 'cairo', -1), null, 'there is nothing before the first city');
  assert.equal(neighbourOf(cities, 'cape_town', 1), null, 'there is nothing after the last city');
  assert.equal(neighbourOf(cities, 'cape_town', -1)?.id, 'windhoek', 'previous from the last city');
  assert.equal(neighbourOf(cities, 'khartoum', 1)?.stageNumber, 4, 'the step follows the route order');
  assert.equal(neighbourOf(cities, null, 1), null, 'no selection steps nowhere');
  assert.equal(neighbourOf(cities, 'not-a-city', 1), null, 'an unknown id steps nowhere');
});

test('the tap target is 44px on screen', () => {
  const scale = 312 / MAP_SIZE.w;
  const radius = tapRadiusFor(312, MAP_SIZE.h * scale, MAP_SIZE.w, MAP_SIZE.h);
  assert.ok(Math.abs(tapTargetPx(radius, scale) - TAP_TARGET_PX) < 0.01);
  assert.equal(tapRadiusFor(0, 0, MAP_SIZE.w, MAP_SIZE.h), TAP_TARGET_PX / 2, 'one map unit is one pixel until measured');
});

test('the map component uses these functions instead of its own sums', async () => {
  const source = await readFile(new URL('../src/shared/map/WorldMap.tsx', import.meta.url), 'utf8');
  for (const name of ['neighbourOf', 'labelFor', 'labelPoint', 'routePath', 'tapRadiusFor']) {
    assert.ok(source.includes(`${name}(`), `the map must use ${name}`);
  }
});
