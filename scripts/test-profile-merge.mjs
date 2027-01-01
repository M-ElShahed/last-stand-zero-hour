import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: mergeModule } = await loadTsGraph('../src/platform/profileMerge.ts');
const { mergeProfileMonotonic, applyGoldGrant } = mergeModule;

const base = (over = {}) => ({
  ownerId: 'user-1',
  gold: 1000,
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
  unlockedHeroes: ['marcus', 'elena', 'tarek'],
  unlockedWeapons: ['ar_m4', 'smg_mp5'],
  selectedHeroId: 'marcus',
  ...over,
});

test('a purchase that lowers gold is written as it stands', () => {
  // The mutation this catches: clamping gold to the stored value. That makes every hero, weapon and
  // upgrade free - stored 1000, pay 600, written 1000 with the unlock kept.
  const bought = base({ gold: 400, unlockedHeroes: ['marcus', 'elena', 'tarek', 'sara'] });
  const merged = mergeProfileMonotonic(base({ gold: 1000 }), bought);
  assert.equal(merged.gold, 400, 'spending 600 must leave 400, not the stored 1000');
  assert.ok(merged.unlockedHeroes.includes('sara'), 'and the hero it bought must be kept');
});

test('a grant from a stale read adds to the balance stored now', () => {
  // The mutation this catches: computing the balance from a getDoc taken before the transaction and
  // then letting the merge keep the stored value, which silently loses the grant.
  const staleRead = base({ gold: 1000 });
  const afterGrant = applyGoldGrant(staleRead, 150);
  assert.equal(afterGrant.gold, 1150);
  // And the write it feeds adds to whatever the transaction read, not to the stale copy.
  const storedNow = base({ gold: 1200 });
  const written = mergeProfileMonotonic(storedNow, afterGrant);
  assert.equal(written.gold, 1150, 'gold is not clamped: the transaction already read the stored value');
});

test('a grant adds to the stored balance when the transaction read a higher one', () => {
  const grantedInsideTransaction = applyGoldGrant(base({ gold: 5000 }), 150);
  assert.equal(grantedInsideTransaction.gold, 5150);
});

test('a stale copy missing an unlock does not drop the unlock', () => {
  // Heroes and weapons are paid for. A device that never saw the purchase must not write it away.
  const stale = base({ unlockedHeroes: ['marcus'], unlockedWeapons: ['ar_m4'] });
  const merged = mergeProfileMonotonic(base(), stale);
  assert.deepEqual([...merged.unlockedHeroes].sort(), ['elena', 'marcus', 'tarek']);
  assert.deepEqual([...merged.unlockedWeapons].sort(), ['ar_m4', 'smg_mp5']);
});

test('an unlock bought now is written through', () => {
  const merged = mergeProfileMonotonic(base(), base({ unlockedHeroes: ['marcus', 'sara'] }));
  assert.ok(merged.unlockedHeroes.includes('sara'));
  assert.ok(merged.unlockedHeroes.includes('elena'), 'and nothing already owned is lost');
});

test('progress counters keep the higher stored value', () => {
  const stale = base({ highestStage: 1, totalStars: 0, totalKills: 0, endlessBestWave: 0, bestSquadReached: 1, battlePassXp: 0, battlePassClaimedTier: 0 });
  const merged = mergeProfileMonotonic(base(), stale);
  assert.equal(merged.highestStage, 15);
  assert.equal(merged.totalStars, 40);
  assert.equal(merged.totalKills, 4200);
  assert.equal(merged.endlessBestWave, 12);
  assert.equal(merged.bestSquadReached, 4);
  assert.equal(merged.battlePassXp, 900);
  assert.equal(merged.battlePassClaimedTier, 7);
});

test('a counter that genuinely rose is written through', () => {
  const merged = mergeProfileMonotonic(base(), base({ highestStage: 16 }));
  assert.equal(merged.highestStage, 16);
});

test('stars per stage never go down', () => {
  const merged = mergeProfileMonotonic(base({ stageStars: { '3': 3, '7': 2 } }), base({ stageStars: { '3': 1, '9': 2 } }));
  assert.equal(merged.stageStars['3'], 3);
  assert.equal(merged.stageStars['7'], 2);
  assert.equal(merged.stageStars['9'], 2);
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
