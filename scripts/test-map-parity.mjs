import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

/**
 * The map and the campaign have to be the same list.
 *
 * The map used to carry its own hand-written city list, which is how it ended up
 * showing Madrid, London and Istanbul while the campaign ran Cairo to Johannesburg.
 * `worldData.ts` now generates its playable nodes from `CITIES`, and this suite
 * proves the generation actually happened: a node that disagrees with the campaign
 * about a name, a stage number or a boss flag fails here instead of on the map.
 */

async function transpileToUrl(relPath) {
  const src = await readFile(new URL(relPath, import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return `data:text/javascript;base64,${Buffer.from(out).toString('base64')}`;
}

const citiesUrl = await transpileToUrl('../src/game/cities.ts');
const cities = await import(citiesUrl);

const worldSrc = await readFile(new URL('../src/shared/map/worldData.ts', import.meta.url), 'utf8');
const worldOut = ts.transpileModule(worldSrc.replace("from '../../game/cities'", `from '${citiesUrl}'`), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const world = await import(`data:text/javascript;base64,${Buffer.from(worldOut).toString('base64')}`);

const playableNodes = world.DEFAULT_WORLD_REGIONS
  .filter((region) => region.unlocked)
  .flatMap((region) => region.cities.map((city) => ({ ...city, region: region.id })));

test('every campaign city has exactly one playable node on the map', () => {
  const byId = new Map();
  for (const node of playableNodes) {
    assert.equal(byId.has(node.id), false, `${node.id} is on the map twice`);
    byId.set(node.id, node);
  }
  assert.equal(byId.size, cities.CITIES.length, 'the map and the campaign disagree on how many cities exist');

  const wrong = [];
  for (const city of cities.CITIES) {
    const node = byId.get(city.id);
    if (!node) {
      wrong.push(`${city.id} (stage ${city.stage}) is not on the map`);
      continue;
    }
    if (node.stageNumber !== city.stage) wrong.push(`${city.id}: map says stage ${node.stageNumber}, campaign says ${city.stage}`);
    if (node.order !== city.stage) wrong.push(`${city.id}: map order ${node.order} is not its stage`);
    if (node.nameEn !== city.nameEn) wrong.push(`${city.id}: map name "${node.nameEn}" vs campaign "${city.nameEn}"`);
    if (node.nameAr !== city.nameAr) wrong.push(`${city.id}: Arabic name drifted from the campaign`);
    const isBossStage = city.boss === 'liberation';
    if (Boolean(node.isBoss) !== isBossStage) {
      wrong.push(`${city.id}: boss flag ${Boolean(node.isBoss)} vs campaign ${isBossStage}`);
    }
    if (node.region !== 'africa') wrong.push(`${city.id}: chapter 1 is one continent, not ${node.region}`);
  }
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('locked regions carry no campaign stages', () => {
  for (const region of world.DEFAULT_WORLD_REGIONS) {
    if (region.unlocked) continue;
    for (const city of region.cities) {
      assert.equal(
        city.stageNumber,
        undefined,
        `${region.id} is locked, so ${city.id} cannot claim a campaign stage`
      );
    }
  }
});

test('the stage numbers on the map run 1..15 with no gaps', () => {
  const stages = playableNodes.map((node) => node.stageNumber).sort((a, b) => a - b);
  assert.deepEqual(stages, Array.from({ length: 15 }, (_, i) => i + 1));
});

test('every playable node sits inside the Africa viewBox', () => {
  const africa = world.DEFAULT_WORLD_REGIONS.find((region) => region.id === 'africa');
  assert.ok(africa, 'the map needs an Africa region');
  const [minX, minY, width, height] = africa.viewBox.split(' ').map(Number);
  for (const node of africa.cities) {
    assert.ok(
      node.x >= minX && node.x <= minX + width && node.y >= minY && node.y <= minY + height,
      `${node.id} at (${node.x}, ${node.y}) is outside the Africa viewBox`
    );
  }
});
