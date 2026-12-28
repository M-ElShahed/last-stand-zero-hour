import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadModule(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

// bestiary.ts imports CITIES, which imports nothing, so transpile both and stub the import.
const cities = await loadModule('../src/game/cities.ts');
const bestiarySrc = await readFile(new URL('../src/game/bestiary.ts', import.meta.url), 'utf8');
const patched = bestiarySrc.replace(
  /import \{ CITIES \} from '\.\/cities';/,
  `const CITIES = ${JSON.stringify(cities.CITIES)};`
);
const out = ts.transpileModule(patched, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);

test('every entry is unique and lands on a real stage', () => {
  const ids = m.BESTIARY.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate id in the bestiary');
  for (const entry of m.BESTIARY) {
    assert.ok(entry.stage >= 1 && entry.stage <= 15, `${entry.id} has stage ${entry.stage}`);
    assert.ok(cities.CITIES.some((c) => c.stage === entry.stage), `${entry.id} points at no city`);
    assert.ok(entry.armor >= 0 && entry.armor <= 5 && entry.speed >= 0 && entry.speed <= 5);
    assert.ok(entry.skillsEn.length === entry.skillsAr.length, `${entry.id} skill text out of sync`);
  }
});

test('the guide only lists kinds the engine can spawn', async () => {
  // The review caught this: three entries (ravager, acid_matriarch, armored_juggernaut)
  // existed nowhere but the guide, so the bestiary could never reach 100%.
  const director = await readFile(new URL('../src/game/tacticalDirector.ts', import.meta.url), 'utf8');
  const union = director.match(/export type TacticalEnemyKind =([^;]+);/);
  assert.ok(union, 'could not read the archetype union');
  const spawnable = new Set(union[1].split('|').map((part) => part.trim().replace(/['"]/g, '')));
  for (const entry of m.BESTIARY) {
    assert.ok(spawnable.has(entry.id), `${entry.id} is in the guide but the engine never spawns it`);
  }
  // Not every kind in the engine's union reaches the road: bloater has behaviour and a mesh but
  // no spawner, so it is a content decision, not a guide entry. test-bestiary-stages.mjs owns the
  // first-spawn-stage truth and names that gap explicitly.
  assert.ok(m.BESTIARY.length <= spawnable.size, 'the guide cannot be larger than the engine union');
});

test('the order is the order the campaign introduces them', () => {
  const stages = m.BESTIARY.map((e) => e.stage);
  for (let i = 1; i < stages.length; i += 1) {
    assert.ok(stages[i] >= stages[i - 1], `bestiary is out of stage order at ${m.BESTIARY[i].id}`);
  }
});

test('a locked card names its stage and the city the campaign puts there', () => {
  // The city name comes from the campaign data, not from a copy in this test: renaming a
  // stage must not leave the guide pointing at a city that no longer exists.
  const entry = m.bestiaryEntry('brute');
  const hint = m.bestiaryUnlockHint(entry);
  const city = cities.CITIES.find((c) => c.stage === entry.stage);
  assert.ok(city, `the guide's stage ${entry.stage} has no city`);
  assert.match(hint.en, new RegExp(`Stage ${entry.stage}`));
  assert.ok(hint.en.includes(city.nameEn), `the hint should name ${city.nameEn}: ${hint.en}`);
  assert.ok(hint.ar.includes(`المرحلة ${entry.stage}`));
});

test('an encounter pays intel gold once and never again', () => {
  const first = m.recordDiscovery([], 'runner');
  assert.equal(first.isNew, true);
  assert.equal(first.gold, m.INTEL_GOLD);
  assert.deepEqual(first.discovered, ['runner']);
  const again = m.recordDiscovery(first.discovered, 'runner');
  assert.equal(again.isNew, false);
  assert.equal(again.gold, 0);
  assert.deepEqual(again.discovered, ['runner']);
});

test('an unknown id changes nothing, so a bad save cannot inflate the guide', () => {
  const result = m.recordDiscovery(['walker', 'not_a_zombie'], 'also_fake');
  assert.equal(result.isNew, false);
  assert.equal(result.gold, 0);
  assert.deepEqual(result.discovered, ['walker']);
});

test('progress counts distinct known entries', () => {
  const p = m.bestiaryProgress(['walker', 'walker', 'brute', 'nope']);
  assert.equal(p.found, 2);
  assert.equal(p.total, m.BESTIARY.length);
  assert.equal(p.percent, Math.round((2 / m.BESTIARY.length) * 100));
  assert.equal(m.bestiaryProgress(undefined).found, 0);
});

test('cards keep guide order and light only what was discovered', () => {
  const cards = m.bestiaryCards(['brute']);
  assert.equal(cards.length, m.BESTIARY.length);
  assert.deepEqual(cards.map((c) => c.entry.id), m.BESTIARY.map((e) => e.id));
  assert.equal(cards.filter((c) => c.discovered).length, 1);
  assert.equal(cards.find((c) => c.discovered).entry.id, 'brute');
});
