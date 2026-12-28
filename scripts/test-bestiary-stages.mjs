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

test('the ambush ladder is what the engine actually spawns', () => {
  // The ambush runs on its own timer from the first second of every stage, so it decides the
  // charger's debut more than the formations do. The engine must take its kinds from the ladder.
  const start = engineSource.indexOf('nextChargerAmbushTimer <= 0');
  assert.ok(start > 0, 'the charger ambush loop is gone');
  const block = engineSource.slice(start, start + 1800);
  assert.ok(block.includes('ambushKindsFor('), 'the ambush must read its ladder, not a fixed list');
  assert.equal(
    /spawnZombie\('charger'/.test(block),
    false,
    'a hardcoded charger in the ambush is what put it in stage 1'
  );
  for (const stage of [1, 2, 3, 4, 15]) {
    const kinds = director.ambushKindsFor(stage);
    assert.ok(kinds.includes('walker'), 'walkers always ambush');
    assert.equal(kinds.includes('runner'), stage >= 2, `runner ambush from stage 2 (stage ${stage})`);
    assert.equal(kinds.includes('charger'), stage >= 4, `charger ambush from stage 4 (stage ${stage})`);
  }
});

test('the horde surge is on the ladder too', () => {
  // The surge is the third spawner, and it used to pick kinds inline. If it is not on the
  // ladder, the guide proves a ladder the player never meets.
  const start = engineSource.indexOf('planSurge(');
  assert.ok(start > 0, 'the surge must read its kinds from the ladder');
  const block = engineSource.slice(start, start + 400);
  assert.equal(
    /i % 3 === 0 \? 'runner'/.test(engineSource),
    false,
    'the inline surge picker is what put three runners in stage 1'
  );
  assert.ok(block.includes('surge.kinds'), 'the surge must spawn the planned kinds');
  // Calling planSurge is not enough: it has to be handed this stage. A hardcoded 4 would pass
  // every check above and still put the charger in stage 1.
  assert.ok(
    /planSurge\(\s*stage\.stage\s*\)/.test(block),
    'the surge must be planned for the stage being played'
  );

  const stage1 = director.planSurge(1);
  assert.deepEqual(
    [...new Set(stage1.kinds)],
    ['walker'],
    'stage 1 can only surge walkers'
  );
  const stage2 = director.planSurge(2);
  assert.ok(stage2.kinds.includes('runner'), 'runners join the surge at stage 2');
  assert.equal(stage2.kinds.includes('charger'), false, 'no charger before stage 4');
  assert.equal(stage2.kinds.includes('shielder'), false, 'no shielder before stage 3');
  const stage4 = director.planSurge(4);
  assert.ok(stage4.kinds.includes('charger'), 'the charger joins the surge at stage 4');
  for (const stage of [1, 2, 3, 4, 5, 15]) {
    const plan = director.planSurge(stage);
    assert.equal(plan.kinds.length, plan.count, `stage ${stage} surge plan is short`);
    const allowed = new Set(director.surgeKindsFor(stage));
    for (const kind of plan.kinds) {
      assert.ok(allowed.has(kind), `${kind} surged in stage ${stage} below its debut`);
    }
  }
});

test('every guide entry debuts on the stage the engine first spawns it', () => {
  const first = director.firstSpawnStages();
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
  const first = director.firstSpawnStages();
  const guideIds = new Set(bestiary.BESTIARY.map((e) => e.id));
  for (const entry of bestiary.BESTIARY) {
    assert.ok(entry.id in first, `${entry.id} is in the guide but nothing spawns it`);
  }
  // Every kind the engine can draw must now have a spawner, since the ladder gives each a stage.
  const union = ['walker', 'runner', 'charger', 'spitter', 'bloater', 'shielder', 'brute'];
  const unspawned = union.filter((kind) => !(kind in first));
  assert.deepEqual(unspawned, [], `kinds with no spawner: ${unspawned.join(', ')}`);
  assert.equal(guideIds.size, union.length, 'the guide and the engine union must match');
});

test('a stage hint points at a city that exists', () => {
  for (const entry of bestiary.BESTIARY) {
    assert.ok(cities.CITIES.some((c) => c.stage === entry.stage), `${entry.id} points at no city`);
  }
});
