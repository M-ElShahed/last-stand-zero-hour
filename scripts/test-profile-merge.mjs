import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: mergeModule } = await loadTsGraph('../src/platform/profileMerge.ts');
const { mergeProfileMonotonic } = mergeModule;

const base = (over = {}) => ({
  ownerId: 'user-1',
  gold: 5000,
  highestStage: 15,
  totalStars: 40,
  totalKills: 4200,
  endlessBestWave: 12,
  bestSquadReached: 4,
  battlePassXp: 900,
  battlePassClaimedTier: 7,
  dailyKills: 3,
  dailyStreak: 9,
  stageStars: { '3': 3, '7': 2 },
  claimedMissions: ['m1', 'm2'],
  discoveredZombies: ['runner'],
  selectedHeroId: 'marcus',
  ...over,
});

test('a write can never lower gold', () => {
  // The mutation this catches: a device seeded with a fresh profile (100 gold) writing over an
  // account holding 5000. This is the bug the whole gate exists for.
  const merged = mergeProfileMonotonic(base(), base({ gold: 100 }));
  assert.equal(merged.gold, 5000);
});

test('a write can raise gold', () => {
  const merged = mergeProfileMonotonic(base({ gold: 100 }), base({ gold: 5000 }));
  assert.equal(merged.gold, 5000);
});

test('every monotonic counter keeps the higher stored value', () => {
  const stale = base({
    gold: 1,
    highestStage: 1,
    totalStars: 0,
    totalKills: 0,
    endlessBestWave: 0,
    bestSquadReached: 1,
    battlePassXp: 0,
    battlePassClaimedTier: 0,
  });
  const merged = mergeProfileMonotonic(base(), stale);
  assert.equal(merged.gold, 5000);
  assert.equal(merged.highestStage, 15);
  assert.equal(merged.totalStars, 40);
  assert.equal(merged.totalKills, 4200);
  assert.equal(merged.endlessBestWave, 12);
  assert.equal(merged.bestSquadReached, 4);
  assert.equal(merged.battlePassXp, 900);
  assert.equal(merged.battlePassClaimedTier, 7);
});

test('a counter that genuinely rose is written through', () => {
  const merged = mergeProfileMonotonic(base(), base({ highestStage: 16, gold: 7000 }));
  assert.equal(merged.highestStage, 16);
  assert.equal(merged.gold, 7000);
});

test('stars per stage never go down', () => {
  const merged = mergeProfileMonotonic(base({ stageStars: { '3': 3, '7': 2 } }), base({ stageStars: { '3': 1, '9': 2 } }));
  assert.equal(merged.stageStars['3'], 3, 'a stage that had 3 stars keeps 3');
  assert.equal(merged.stageStars['7'], 2, 'a stage missing from the write keeps its stars');
  assert.equal(merged.stageStars['9'], 2, 'a new stage is written');
});

test('sets only grow: a mission claimed on another device is not lost', () => {
  const merged = mergeProfileMonotonic(
    base({ claimedMissions: ['m1', 'm2'], discoveredZombies: ['runner', 'spitter'] }),
    base({ claimedMissions: ['m3'], discoveredZombies: [] })
  );
  assert.deepEqual([...merged.claimedMissions].sort(), ['m1', 'm2', 'm3']);
  assert.deepEqual([...merged.discoveredZombies].sort(), ['runner', 'spitter']);
});

test('daily counters are NOT maxed: they reset every day', () => {
  const merged = mergeProfileMonotonic(base({ dailyKills: 3, dailyStreak: 9 }), base({ dailyKills: 0, dailyStreak: 1 }));
  assert.equal(merged.dailyKills, 0);
  assert.equal(merged.dailyStreak, 1);
});

test('a brand-new account keeps its seed untouched', () => {
  const seed = base({ gold: 100, highestStage: 1 });
  assert.deepEqual(mergeProfileMonotonic(null, seed), seed);
});

test('non-counter fields come from the write', () => {
  const merged = mergeProfileMonotonic(base({ selectedHeroId: 'marcus' }), base({ selectedHeroId: 'elena' }));
  assert.equal(merged.selectedHeroId, 'elena');
});
