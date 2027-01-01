import test from 'node:test';
import assert from 'node:assert/strict';
import { readSource } from './lib-repo-source.mjs';

const { RUN_EVENTS, eventsFor, planRunEvents, pickEndlessEvent } = await import('../src/game/runEvents.ts');
const { STAGE_EASE, stageEase, retryDamageMult, FULL_RETRY_HELP_LOSSES } = await import('../src/shared/data/balanceConfig.ts');
const { CITIES } = await import('../src/game/cities.ts');

/** A repeatable 0..1 stream. */
const rolls = (seed) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

test('every stage has events, none repeats in a run, and all are over before the boss', () => {
  for (const city of CITIES) {
    for (let seed = 1; seed <= 60; seed++) {
      const plan = planRunEvents(city.stage, city.durationSec, rolls(seed));
      assert.ok(plan.length >= 2, `stage ${city.stage} got ${plan.length} events`);
      const ids = plan.map((e) => e.id);
      // Two events are all stage 1 has unlocked; from stage 2 there is enough to never repeat.
      if (eventsFor(city.stage).length >= plan.length) assert.equal(new Set(ids).size, ids.length, `stage ${city.stage}: ${ids}`);
      plan.forEach((e, i) => {
        assert.ok(RUN_EVENTS[e.id].minStage <= city.stage, `${e.id} came early, on stage ${city.stage}`);
        const end = e.at + RUN_EVENTS[e.id].seconds;
        assert.ok(end <= (plan[i + 1]?.at ?? city.durationSec - 3) + 1e-9, `stage ${city.stage}: ${e.id} runs into what follows`);
      });
    }
  }
});

test('a run does not open with the event the last one opened with', () => {
  for (let seed = 1; seed <= 80; seed++) {
    assert.notEqual(planRunEvents(5, 70, rolls(seed), 'rush')[0].id, 'rush');
  }
});

test('Endless never draws the same event twice in a row, and never one from a later wave', () => {
  let last;
  const roll = rolls(7);
  for (let wave = 1; wave <= 200; wave++) {
    const id = pickEndlessEvent(wave, roll(), last);
    assert.notEqual(id, last);
    assert.ok(RUN_EVENTS[id].minStage <= wave + 1);
    last = id;
  }
});

test('every event says what to do and what it pays, in both languages', () => {
  for (const e of Object.values(RUN_EVENTS)) {
    for (const text of [e.titleEn, e.titleAr, e.rewardEn, e.rewardAr]) assert.ok(text.trim().length > 0, e.id);
    assert.ok(/[\u0600-\u06ff]/.test(e.titleAr) && /[\u0600-\u06ff]/.test(e.rewardAr), `${e.id} is not in Arabic`);
    assert.ok(e.titleEn.length <= 30, `${e.id} does not fit the strip`);
    assert.ok(e.gold > 0 && e.gold <= 45, `${e.id} pays ${e.gold}`);
  }
});

test('the engine clears events between runs and holds gates back while one runs', async () => {
  const engine = await readSource('src/game/GameEngine.ts');
  const clear = /private clearCombatWorld\(\): void \{[\s\S]{0,120}/.exec(engine)[0];
  assert.match(clear, /this\.runEvents\.clear\(\)/);
  assert.match(engine, /if \(!this\.runEvents\.active\) this\.nextEventTimer -= dt;/);
});

test('stage easing covers the campaign and only ever helps', () => {
  assert.equal(STAGE_EASE.length, CITIES.length);
  for (const { damage, pace } of STAGE_EASE) {
    assert.ok(damage >= 0.4 && damage <= 1, `damage ${damage}`);
    assert.ok(pace >= 1 && pace <= 1.6, `pace ${pace}`);
  }
  assert.deepEqual(stageEase(0), STAGE_EASE[0]);
  assert.deepEqual(stageEase(99), STAGE_EASE.at(-1));
});

test('losing once changes nothing; losing again and again eases off, with a floor', () => {
  assert.equal(retryDamageMult(0), 1);
  assert.equal(retryDamageMult(1), 1);
  assert.ok(retryDamageMult(2) < 1);
  assert.equal(retryDamageMult(50), retryDamageMult(FULL_RETRY_HELP_LOSSES));
  assert.ok(retryDamageMult(FULL_RETRY_HELP_LOSSES - 1) > retryDamageMult(FULL_RETRY_HELP_LOSSES), 'stars are held only at the full help');
  assert.ok(retryDamageMult(50) >= 0.7);
});

test('zombies nobody had time to meet do not cost stars', async () => {
  const engine = await readSource('src/game/GameEngine.ts');
  assert.match(engine, /enemiesFaced = Math\.max\(this\.kills, this\.enemiesSpawned - this\.zombies\.filter\(\(z\) => !z\.dying && !z\.breached\)\.length\)/);
  assert.equal(engine.match(/enemiesSpawned: enemiesFaced/g)?.length, 2, 'the stars and the result screen must agree');
});

test('every hero has a card picture, small enough to arrive before the first gate', async () => {
  const { stat } = await import('node:fs/promises');
  const data = await readSource('src/game/data.ts');
  const ids = [...data.slice(data.indexOf('export const HEROES')).matchAll(/id: '(\w+)',\s*nameAr: [^\n]*\s*nameEn: [^\n]*\s*roleAr:/g)].map((m) => m[1]);
  assert.equal(ids.length, 5);
  for (const id of ids) {
    const file = await stat(new URL(`../public/assets/heroes/${id}.webp`, import.meta.url));
    assert.ok(file.size > 2000 && file.size < 40_000, `${id} is ${file.size} bytes`);
  }
});

test('every squad gate carries the card of whoever joins, and taking it brings that hero', async () => {
  const engine = await readSource('src/game/GameEngine.ts');
  assert.match(engine, /cardHeroId = heroOffer\?\.heroId \?\? \(kind === 'squad' && this\.squadRigs\.length < 4 \? this\.nextSquadmate\(\)\.id : undefined\)/);
  assert.match(engine, /card: cardHeroId \? buildGateCard\(group\) : undefined/);
  assert.match(engine, /this\.addSquadmate\(g\.cardHeroId\)/);
});

test('the acid on the road never looks smaller than the acid that burns', async () => {
  const warnings = await readSource('src/game/engine/RoadWarnings.ts');
  const [mid, a, b] = warnings.match(/float shore = ([\d.]+) \+ ([\d.]+) \* sin\([^)]*\) \+ ([\d.]+) \* sin/).slice(1).map(Number);
  const quad = Number(warnings.match(/PlaneGeometry\(radius \* ([\d.]+), radius \* \1\), ACID/)[1]) / 2;
  assert.ok((mid - a - b) * quad >= 1, 'the narrowest shore reaches the edge of the burn');
  assert.ok(mid + a + b <= 1, 'and the widest stays on the quad');
});

test('the joined card keeps its picture in front of the page behind it', async () => {
  assert.match(await readSource('src/styles.css'), /\.recruit-card \{[^}]*isolation: isolate;/);
});
