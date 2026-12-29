/**
 * Per-city gameplay aggregates for the admin balance table.
 *
 * Kept in memory on purpose: this is a tuning signal, not an audit trail, and losing a few
 * minutes of samples to a Cloud Run restart is acceptable where a write per run is not. What it
 * must do is stay bounded and never trust the client - every field is clamped on the way in.
 */

import { isKnownCityId } from './cityIds.js';

const MAX_TRACKED_CITIES = 200;

function clampInt(value, min, max) {
  const n = Math.round(Number(value) || 0);
  return Math.max(min, Math.min(max, n));
}

function cleanStr(value, maxLen) {
  return String(value ?? '').slice(0, maxLen);
}

/**
 * The store carries its own cap so the eviction path can be tested without inventing 200 cities
 * (which the id allowlist would refuse anyway).
 */
function createStore({ maxCities = MAX_TRACKED_CITIES } = {}) {
  const store = new Map();
  Object.defineProperty(store, 'maxCities', { value: maxCities, enumerable: false });
  return store;
}

/** Records one finished run. Returns false when the report is unusable. */
function recordGameplay(store, body) {
  const cityId = cleanStr(body && body.cityId, 40).trim();
  if (!cityId) return false;
  // An unknown id is a client that is out of date or a script inventing stages. Either way its
  // numbers do not belong in a table someone will tune from.
  if (!isKnownCityId(cityId)) return false;
  const outcome = body.outcome === 'clear' ? 'clear' : 'death';
  const tier = ['low', 'medium', 'high'].includes(body.graphicsTier) ? body.graphicsTier : 'medium';
  const fps = body.fps && typeof body.fps === 'object' ? body.fps : {};
  const p50 = clampInt(fps.p50, 0, 240);
  const p10 = clampInt(fps.p10, 0, 240);
  const samples = clampInt(fps.samples, 0, 10000);

  if (!store.has(cityId) && store.size >= (store.maxCities || MAX_TRACKED_CITIES)) {
    const oldest = store.keys().next().value;
    if (oldest) store.delete(oldest);
  }
  const entry = store.get(cityId) || {
    attempts: 0, clears: 0, deaths: 0, progressSum: 0,
    p50Sum: 0, p10Sum: 0, fpsSamples: 0, byTier: {},
  };
  entry.attempts += 1;
  if (outcome === 'clear') {
    entry.clears += 1;
  } else {
    entry.deaths += 1;
    entry.progressSum += clampInt(body.progressPct, 0, 100);
  }
  if (samples > 0) {
    entry.p50Sum += p50;
    entry.p10Sum += p10;
    entry.fpsSamples += 1;
    const tierEntry = entry.byTier[tier] || { p50Sum: 0, count: 0 };
    tierEntry.p50Sum += p50;
    tierEntry.count += 1;
    entry.byTier[tier] = tierEntry;
  }
  store.set(cityId, entry);
  return true;
}

/** The table the dashboard renders: busiest city first. */
function summarizeGameplay(store) {
  return [...store.entries()]
    .map(([cityId, e]) => ({
      cityId,
      attempts: e.attempts,
      clears: e.clears,
      deaths: e.deaths,
      clearRatePct: e.attempts > 0 ? Math.round((e.clears / e.attempts) * 100) : 0,
      avgDeathProgressPct: e.deaths > 0 ? Math.round(e.progressSum / e.deaths) : 0,
      p50Fps: e.fpsSamples > 0 ? Math.round(e.p50Sum / e.fpsSamples) : 0,
      p10Fps: e.fpsSamples > 0 ? Math.round(e.p10Sum / e.fpsSamples) : 0,
      p50ByTier: Object.fromEntries(
        Object.entries(e.byTier).map(([tier, t]) => [tier, t.count > 0 ? Math.round(t.p50Sum / t.count) : 0])
      ),
    }))
    .sort((a, b) => b.attempts - a.attempts);
}

export { createStore, recordGameplay, summarizeGameplay, MAX_TRACKED_CITIES };
