import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, recordGameplay, summarizeGameplay, MAX_TRACKED_CITIES } from '../server/gameplayTelemetry.js';

/**
 * The balance table is only worth reading if its inputs are bounded and honest about what they
 * measure. These tests pin the clamps and the two derived numbers the owner will actually tune on.
 */

test('a clear and a death on the same city produce one row with both halves', () => {
  const store = createStore();
  recordGameplay(store, { cityId: 'cairo', outcome: 'clear', fps: { p50: 60, p10: 40, samples: 100 }, graphicsTier: 'high' });
  recordGameplay(store, { cityId: 'cairo', outcome: 'death', progressPct: 40, fps: { p50: 50, p10: 30, samples: 100 } });
  const rows = summarizeGameplay(store);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].attempts, 2);
  assert.equal(rows[0].clears, 1);
  assert.equal(rows[0].deaths, 1);
  assert.equal(rows[0].clearRatePct, 50);
  assert.equal(rows[0].avgDeathProgressPct, 40);
  assert.equal(rows[0].p50Fps, 55);
});

test('a death progress figure is only averaged over deaths', () => {
  const store = createStore();
  recordGameplay(store, { cityId: 'kigali', outcome: 'clear' });
  recordGameplay(store, { cityId: 'kigali', outcome: 'death', progressPct: 80 });
  recordGameplay(store, { cityId: 'kigali', outcome: 'death', progressPct: 20 });
  const [row] = summarizeGameplay(store);
  assert.equal(row.avgDeathProgressPct, 50, 'the clear must not drag the average toward 0');
});

test('client numbers are clamped, not trusted', () => {
  const store = createStore();
  recordGameplay(store, {
    cityId: 'harare', outcome: 'death', progressPct: 900,
    fps: { p50: 99999, p10: -5, samples: 100 },
  });
  const [row] = summarizeGameplay(store);
  assert.equal(row.avgDeathProgressPct, 100);
  assert.equal(row.p50Fps, 240);
  assert.equal(row.p10Fps, 0);
});

test('an unnamed city is refused rather than filed under an empty key', () => {
  const store = createStore();
  assert.equal(recordGameplay(store, { outcome: 'clear' }), false);
  assert.equal(recordGameplay(store, { cityId: '   ' }), false);
  assert.equal(summarizeGameplay(store).length, 0);
});

test('the table stays bounded and drops the oldest city first', () => {
  // Valid ids are finite on purpose (fifteen cities plus fifteen synthetic keys), so the cap is
  // exercised on a small store rather than by inventing cities the allowlist would refuse.
  const store = createStore({ maxCities: 3 });
  assert.equal(recordGameplay(store, { cityId: 'cairo', outcome: 'clear' }), true);
  assert.equal(recordGameplay(store, { cityId: 'kigali', outcome: 'clear' }), true);
  assert.equal(recordGameplay(store, { cityId: 'harare', outcome: 'clear' }), true);
  assert.equal(recordGameplay(store, { cityId: 'maputo', outcome: 'clear' }), true);
  const rows = summarizeGameplay(store).map((r) => r.cityId);
  assert.equal(rows.length, 3);
  assert.equal(rows.includes('cairo'), false, 'the oldest entry should be evicted');
  assert.deepEqual(rows.sort(), ['harare', 'kigali', 'maputo']);
});

test('every valid id fits under the real cap, so a real flood cannot evict real cities', () => {
  // The guard against the earlier flood: 15 cities + 30 synthetic keys (campaign/endless, 1..15)
  // is 45, well under the 200 cap, so no amount of honest traffic evicts a city.
  const store = createStore();
  const ids = [
    ...['cairo', 'alexandria', 'khartoum', 'nairobi', 'johannesburg', 'kampala', 'kigali',
      'dar_es_salaam', 'lusaka', 'harare', 'gaborone', 'windhoek', 'maputo', 'luanda', 'cape_town'],
    ...Array.from({ length: 15 }, (_, i) => `campaign_s${i + 1}`),
    ...Array.from({ length: 15 }, (_, i) => `endless_s${i + 1}`),
  ];
  for (const cityId of ids) {
    assert.equal(recordGameplay(store, { cityId, outcome: 'clear' }), true, `${cityId} should be accepted`);
  }
  assert.equal(summarizeGameplay(store).length, ids.length);
  assert.ok(ids.length < 200, 'the valid id space must stay under the cap');
});

test('rows come back busiest first', () => {
  const store = createStore();
  recordGameplay(store, { cityId: 'cairo', outcome: 'clear' });
  for (let i = 0; i < 3; i += 1) recordGameplay(store, { cityId: 'kigali', outcome: 'death', progressPct: 10 });
  assert.deepEqual(summarizeGameplay(store).map((r) => r.cityId), ['kigali', 'cairo']);
});

test('the beacon limiter is the anti-cheat one, and it drops rather than queues', async () => {
  const { createRateLimiter } = await import('../server/antiCheat.js');
  const limiter = createRateLimiter({ windowMs: 60_000, max: 3 });
  const now = 1_000_000;
  assert.equal(limiter.allow('ip:1.2.3.4', now), true);
  assert.equal(limiter.allow('ip:1.2.3.4', now + 1), true);
  assert.equal(limiter.allow('ip:1.2.3.4', now + 2), true);
  assert.equal(limiter.allow('ip:1.2.3.4', now + 3), false, 'the fourth beacon in the window is over budget');
  // A different key is unaffected, and the window slides.
  assert.equal(limiter.allow('uid:abc', now + 3), true);
  assert.equal(limiter.allow('ip:1.2.3.4', now + 60_001), true);
});

test('the server city list matches the campaign', async () => {
  // The server cannot import TypeScript, so its allowlist is checked here instead of trusted.
  const { readFile } = await import('node:fs/promises');
  const ts = (await import('typescript')).default;
  const src = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const cities = await import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
  const { CITY_IDS } = await import('../server/cityIds.js');
  assert.deepEqual([...CITY_IDS].sort(), cities.CITIES.map((c) => c.id).sort());
});

test('a city the campaign does not have is refused, a synthetic key is not', async () => {
  const { isKnownCityId } = await import('../server/cityIds.js');
  assert.equal(isKnownCityId('cairo'), true);
  assert.equal(isKnownCityId('atlantis'), false);
  assert.equal(isKnownCityId('campaign_s1'), true);
  assert.equal(isKnownCityId('endless_s15'), true);
  assert.equal(isKnownCityId('campaign_s16'), false, 'a stage past the campaign is not a real key');
  assert.equal(isKnownCityId('endless_s999'), false);
  const store = createStore();
  assert.equal(recordGameplay(store, { cityId: 'atlantis', outcome: 'clear' }), false);
  assert.equal(recordGameplay(store, { cityId: 'cairo', outcome: 'clear' }), true);
});

test('an endless wave past the campaign is still a valid beacon key', async () => {
  // The engine reports the wave as stageNumber, so a run that reached wave 16 used to report
  // endless_s16, which the allowlist refuses. The client keys off the stage the run was opened
  // with, and this pins both halves of that.
  const { isKnownCityId } = await import('../server/cityIds.js');
  assert.equal(isKnownCityId('endless_s1'), true);
  assert.equal(isKnownCityId('endless_s16'), false, 'the server must not accept an invented stage');
  const store = createStore();
  for (const wave of [3, 16, 40]) {
    assert.equal(
      recordGameplay(store, { cityId: 'endless_s1', outcome: 'death', progressPct: wave }),
      true,
      `a run that reached wave ${wave} still reports its opening stage`
    );
  }
  const [row] = summarizeGameplay(store);
  assert.equal(row.attempts, 3);
});
