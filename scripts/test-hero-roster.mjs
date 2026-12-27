import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadTs(relPath) {
  let source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  if (source.includes('../shared/data/platformData')) {
    const platSrc = await readFile(new URL('../src/shared/data/platformData.ts', import.meta.url), 'utf8');
    const platOut = ts.transpileModule(platSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const platUrl = `data:text/javascript;base64,${Buffer.from(platOut).toString('base64')}`;
    source = source.replace(/['"]\.\.\/shared\/data\/platformData['"]/g, JSON.stringify(platUrl));
  }
  if (source.includes('./cities')) {
    const citiesSrc = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
    const citiesOut = ts.transpileModule(citiesSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const citiesUrl = `data:text/javascript;base64,${Buffer.from(citiesOut).toString('base64')}`;
    source = source.replace(/['"]\.\/cities['"]/g, JSON.stringify(citiesUrl));
  }
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

const dataMod = await loadTs('../src/game/data.ts');
const ultMod = await loadTs('../src/game/ultimates.ts');
const engineSource = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

test('hero roster contains 5 unique campaign-reachable heroes including Nour', () => {
  const heroes = dataMod.HEROES;
  assert.equal(heroes.length, 5);
  const ids = new Set(heroes.map((h) => h.id));
  assert.equal(ids.size, 5, 'all 5 hero ids must be unique');
  assert.equal(ids.has('nour'), true, 'fifth hero nour must be in HEROES');
  const freeHeroes = heroes.filter((h) => h.unlockCost === 0);
  assert.equal(freeHeroes.length, 1, 'exactly one hero is free (starter)');
  for (const h of heroes) {
    assert.ok(h.unlockStage >= 1 && h.unlockStage <= 15, `${h.id} must unlock within 15-stage campaign`);
  }
  const nour = heroes.find((h) => h.id === 'nour');
  assert.equal(nour.unlockStage, 11);
  assert.equal(nour.unlockCost, 5200);
});

test('all 5 hero ultimates resolve to distinct branches with varied durations and HUD wiring', () => {
  const kinds = new Set();
  const durations = new Set();
  for (const h of dataMod.HEROES) {
    const spec = ultMod.getHeroUltimateSpec(h.id);
    kinds.add(spec.kind);
    durations.add(spec.durationSec);
    assert.ok(spec.durationSec > 0, `${h.id} ultimate duration must be > 0`);
    assert.ok(engineSource.includes(`id === '${h.id}'`), `GameEngine.triggerUltimate must branch for ${h.id}`);
  }
  assert.equal(kinds.size, 5, 'every hero resolves to a distinct ultimate branch');
  assert.ok(durations.size >= 3, 'ultimateActiveSec must differ across at least three hero presets');
});
