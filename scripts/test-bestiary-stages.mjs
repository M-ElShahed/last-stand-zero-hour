import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadModule(path, replacements = []) {
  let src = await readFile(new URL(path, import.meta.url), 'utf8');
  for (const [from, to] of replacements) src = src.split(from).join(to);
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const director = await loadModule('../src/game/tacticalDirector.ts');
const cities = await loadModule('../src/game/cities.ts');
const citiesUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(
  await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }
).outputText).toString('base64')}`;
const bestiary = await loadModule('../src/game/bestiary.ts', [
  ["from './cities'", `from '${citiesUrl}'`],
]);
const engineSource = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

/** Every kind a formation can put on the road at a given stage, over the whole roll range. */
function formationKindsAtStage(stage) {
  const kinds = new Set();
  for (let roll = 0; roll < 1; roll += 0.005) {
    const plan = director.planFormation({ stage, wave: 1, roll, maxUnits: 99 });
    for (const unit of plan.units) kinds.add(unit.type);
  }
  return kinds;
}

/** First stage each kind can actually appear on, derived from the spawn data. */
function firstSpawnStages() {
  const first = {};
  for (const kind of director.AMBUSH_KINDS) first[kind] = 1;
  for (let stage = 1; stage <= 15; stage += 1) {
    for (const kind of formationKindsAtStage(stage)) {
      if (!(kind in first) || stage < first[kind]) first[kind] = stage;
    }
  }
  return first;
}

test('the ambush really does spawn every kind it claims, every stage', () => {
  // The charger's debut comes from the ambush, not the formations, so the claim has to be
  // checked against the engine loop and not just trusted from the constant.
  const start = engineSource.indexOf('nextChargerAmbushTimer <= 0');
  assert.ok(start > 0, 'the charger ambush loop is gone');
  const block = engineSource.slice(start, start + 1400);
  const spawned = [...block.matchAll(/spawnZombie\('([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(
    [...new Set(spawned)].sort(),
    [...director.AMBUSH_KINDS].sort(),
    'AMBUSH_KINDS must match what the ambush actually spawns'
  );
});

test('every guide entry debuts on the stage the engine first spawns it', () => {
  const first = firstSpawnStages();
  const wrong = [];
  for (const entry of bestiary.BESTIARY) {
    const actual = first[entry.id];
    if (actual === undefined) {
      wrong.push(`${entry.id} never spawns, so the guide can never light it`);
    } else if (actual !== entry.stage) {
      wrong.push(`${entry.id}: guide says stage ${entry.stage}, engine first spawns it at ${actual}`);
    }
  }
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('the guide lists only kinds that actually reach the road', () => {
  const first = firstSpawnStages();
  const guideIds = new Set(bestiary.BESTIARY.map((e) => e.id));
  for (const entry of bestiary.BESTIARY) {
    assert.ok(entry.id in first, `${entry.id} is in the guide but nothing spawns it`);
  }
  // The reverse gap is documented rather than silent: a kind the engine has behaviour for but
  // no spawner is a content decision, not a guide entry.
  const union = ['walker', 'runner', 'charger', 'spitter', 'bloater', 'shielder', 'brute'];
  const unspawned = union.filter((kind) => !(kind in first) && !guideIds.has(kind));
  assert.deepEqual(unspawned, ['bloater'], `unexpected unspawned kinds: ${unspawned.join(', ')}`);
});

test('a stage hint points at a city that exists', () => {
  for (const entry of bestiary.BESTIARY) {
    assert.ok(cities.CITIES.some((c) => c.stage === entry.stage), `${entry.id} points at no city`);
  }
});
