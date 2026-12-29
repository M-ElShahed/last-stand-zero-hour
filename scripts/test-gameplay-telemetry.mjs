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
  // The cap has to be exercised with ids the server accepts, or the test proves nothing about
  // the bound: an unknown city is refused before it ever reaches the table.
  const store = createStore();
  const ids = Array.from({ length: MAX_TRACKED_CITIES + 25 }, (_, i) => `campaign_s${i + 1}`);
  for (const cityId of ids) {
    assert.equal(recordGameplay(store, { cityId, outcome: 'clear' }), true, `${cityId} should be accepted`);
  }
  const rows = summarizeGameplay(store);
  assert.equal(rows.length, MAX_TRACKED_CITIES);
  assert.equal(rows.some((r) => r.cityId === ids[0]), false, 'the oldest entry should be gone');
  assert.equal(rows.some((r) => r.cityId === ids[ids.length - 1]), true);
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
  assert.equal(isKnownCityId('endless_s14'), true);
  const store = createStore();
  assert.equal(recordGameplay(store, { cityId: 'atlantis', outcome: 'clear' }), false);
  assert.equal(recordGameplay(store, { cityId: 'cairo', outcome: 'clear' }), true);
});
