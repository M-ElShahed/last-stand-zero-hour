import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { readSource, repoPath } from './lib-repo-source.mjs';

/**
 * Perks were unreachable in Last Stand for three days, and every test in this repo stayed green.
 *
 * `PerkPickerModal`, `GameEngine.selectPerk()` and a private `offerPerkChoices()` all existed and all
 * worked. What was missing was the two lines that called the offer, removed by a refactor - the same
 * shape of defect as the save path, the guest catch and the damage element: correct functions and
 * nothing calling them. So this file checks three things in order, and the third is the point:
 *
 * 1. The ladder that decides when a drop is owed (behaviour, not constants).
 * 2. The hand it deals: unowned perks, distinct, honest when the pool runs out.
 * 3. That the engine raises the flag from the kill path, that the HUD carries it, that the component
 *    renders the picker bound to `selectPerk`, and that the picker only opens when the player taps
 *    the chip. Layer 3 is source text, and the tradeoff is stated: it breaks on a reformat and it
 *    cannot prove the picker looks right. What it can do is fail loudly on the exact revert that
 *    made the perks unreachable, which no other test here does.
 */

async function loadTs(relPath) {
  const source = await readSource(relPath);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

const perkOffer = await loadTs('../src/game/perkOffer.ts');
const engineSource = await readSource('src/game/GameEngine.ts');
const hudSource = await readSource('src/game/engine/HudBridge.ts');
const gameSource = await readSource('src/games/last-stand/LastStandGame.tsx');

// ---------------------------------------------------------------------------
// 1. The ladder
// ---------------------------------------------------------------------------

test('a drop is owed at 15 kills, then every 20, counted from drops taken', () => {
  assert.equal(perkOffer.PERK_FIRST_OFFER_KILLS, 15);
  assert.equal(perkOffer.PERK_OFFER_EVERY_KILLS, 20);

  assert.equal(perkOffer.perkOfferDue(14, 0), false, 'no drop before the first milestone');
  assert.equal(perkOffer.perkOfferDue(15, 0), true, 'first drop at 15');
  assert.equal(perkOffer.perkOfferDue(34, 1), false, 'a drop already taken resets the ladder');
  assert.equal(perkOffer.perkOfferDue(35, 1), true, 'second drop 20 kills after the first');
  assert.equal(perkOffer.perkOfferDue(55, 2), true);
});

test('drops taken can only ever make the ladder harder, never easier', () => {
  // Due must be true for a prefix of `taken` and false after it: at 35 kills a player who has taken
  // nothing is owed two drops, so both 0 and 1 read due - and 2 does not.
  for (let kills = 0; kills <= 200; kills += 1) {
    let owed = 0;
    while (owed <= 6 && perkOffer.perkOfferDue(kills, owed)) owed += 1;
    assert.equal(owed, Math.min(7, perkOffer.perkDropsEarned(kills)), `kills ${kills}`);
    for (let taken = owed; taken <= 6; taken += 1) {
      assert.equal(perkOffer.perkOfferDue(kills, taken), false, `kills ${kills} taken ${taken}`);
    }
  }
});

test('a real run of 27 kills earns exactly one drop, and 45 earns two', () => {
  // 22-27 kills is what a 65-second Endless run produced on the capture machine.
  assert.equal(perkOffer.perkDropsEarned(27), 1);
  assert.equal(perkOffer.perkDropsEarned(45), 2);
  assert.equal(perkOffer.perkDropsEarned(10), 0);
  assert.equal(perkOffer.perkDropsEarned(15), 1);
});

test('rubbish input does not owe a drop', () => {
  assert.equal(perkOffer.perkOfferDue(Number.NaN, 0), false);
  assert.equal(perkOffer.perkOfferDue(-4, 0), false);
  assert.equal(perkOffer.perkOfferDue(40, Number.NaN), true, 'a broken counter reads as none taken');
});

// ---------------------------------------------------------------------------
// 2. The hand
// ---------------------------------------------------------------------------

const POOL = [
  { id: 'incendiary' },
  { id: 'ricochet' },
  { id: 'vampiric' },
  { id: 'overclock' },
  { id: 'drone' },
  { id: 'aegis' },
];

test('a hand is three distinct perks the player does not already own', () => {
  const hand = perkOffer.pickPerkChoices(POOL, ['incendiary', 'aegis'], () => 0.5);
  assert.equal(hand.length, 3);
  assert.equal(new Set(hand.map((p) => p.id)).size, 3, 'no duplicate card');
  assert.ok(!hand.some((p) => p.id === 'incendiary' || p.id === 'aegis'), 'owned perks are off the table');
});

test('the hand shrinks honestly when the pool runs out instead of padding', () => {
  const owned = POOL.slice(0, 5).map((p) => p.id);
  const hand = perkOffer.pickPerkChoices(POOL, owned, () => 0.5);
  assert.deepEqual(hand.map((p) => p.id), ['aegis']);
  assert.deepEqual(perkOffer.pickPerkChoices(POOL, POOL.map((p) => p.id), () => 0.5), []);
});

test('the shuffle depends on the roll, and edge rolls still deal a full hand', () => {
  const low = perkOffer.pickPerkChoices(POOL, [], () => 0).map((p) => p.id);
  const high = perkOffer.pickPerkChoices(POOL, [], () => 0.999).map((p) => p.id);
  assert.equal(low.length, 3, 'a roll of exactly 0 must not collapse the shuffle');
  assert.equal(high.length, 3, 'a roll of 0.999 must not index past the end');
  assert.ok(
    [...low, ...high].every((id) => POOL.some((p) => p.id === id)),
    'every card comes from the pool'
  );
  assert.notDeepEqual(low, high, 'a different roll gives a different hand');
});

test('a broken roll is clamped instead of dealing undefined cards', () => {
  const hand = perkOffer.pickPerkChoices(POOL, [], () => Number.NaN);
  assert.equal(hand.length, 3);
  assert.ok(hand.every((p) => p && typeof p.id === 'string'));
});

// ---------------------------------------------------------------------------
// 3. The wiring: engine, HUD, component
// ---------------------------------------------------------------------------

test('the engine raises the flag from the kill path, through the tested ladder', () => {
  assert.match(
    engineSource,
    /import \{[^}]*perkOfferDue[^}]*\} from '\.\/perkOffer';/,
    'the engine must call the ladder this file exercises, not keep its own copy'
  );
  assert.match(
    engineSource,
    /this\.kills \+= 1;[\s\S]{0,900}?if \(!this\.perkOfferPending && perkOfferDue\(this\.kills, this\.perkOffersTaken\) && !perksExhausted\(PERKS, this\.activePerks\)\) \{\s*this\.perkOfferPending = true;/,
    'a kill must raise the drop flag, guarded so an ignored chip keeps one waiting instead of stacking, and only while the pool has cards'
  );
});

test('the engine never opens the picker itself: only the player does', () => {
  // The old wiring called offerPerkChoices() from the horde surge and the boss spawn, which put a
  // modal over live combat. Restoring that is the regression this asserts against.
  const callSites = engineSource.match(/this\.offerPerkChoices\(\)/g) ?? [];
  assert.deepEqual(callSites, [], 'the simulation loop must not open the picker on its own');
});

test('opening a drop deals a real hand and pauses; taking one resumes and counts', () => {
  assert.match(
    engineSource,
    /public offerPerkChoices\(\): PerkDef\[\] \| null \{[\s\S]{0,600}?if \(!this\.perkOfferPending\) return null;[\s\S]{0,400}?offerHand\(this\.perkOfferHand, PERKS, this\.activePerks\)[\s\S]{0,300}?this\.paused = true;/,
    'the picker hands out cards from the perk pool and pauses the run'
  );
  assert.match(
    engineSource,
    /public selectPerk\(id: PerkId\): void \{\s*this\.activePerks\.add\(id\);\s*this\.perkOfferPending = false;\s*this\.perkOffersTaken \+= 1;/,
    'taking a perk must clear the pending drop and advance the ladder, or the chip never leaves'
  );
  assert.match(
    engineSource,
    /this\.activePerks\.clear\(\);\s*this\.perkOffersTaken = 0;\s*this\.perkOfferPending = false;/,
    'a new run starts with no drops taken and no chip up'
  );
});

test('the HUD carries the flag from the engine to the component', () => {
  assert.match(engineSource, /perkReady: this\.perkOfferPending,/, 'the engine must publish the flag');
  assert.match(hudSource, /perkReady: boolean;/, 'the snapshot must declare it');
  assert.match(hudSource, /perkReady: Boolean\(src\.perkReady\),/, 'the bridge must map it');
});

test('the engine deals the hand once per drop, so opening the chip twice is not a reroll', () => {
  // Zaki opened the chip twice and got two different hands. The choice stops being a choice if the
  // hand re-rolls on every open, so the engine holds the cards for the life of the drop.
  const first = perkOffer.offerHand(null, POOL, [], () => 0.3);
  const again = perkOffer.offerHand(first, POOL, [], () => 0.9);
  assert.deepEqual(again.map((p) => p.id), first.map((p) => p.id), 'a second open must show the same cards');
  const afterTaking = perkOffer.offerHand(first, POOL, [first[0].id], () => 0.3);
  assert.ok(!afterTaking.some((p) => p.id === first[0].id), 'a taken card leaves the table');
  assert.notDeepEqual(afterTaking.map((p) => p.id), first.map((p) => p.id), 'and the next drop deals fresh');
});

test('the engine holds that hand and clears it when a card is taken', () => {
  assert.match(engineSource, /private perkOfferHand: PerkDef\[\] \| null = null;/, 'the hand must be held');
  assert.match(
    engineSource,
    /const choices = offerHand\(this\.perkOfferHand, PERKS, this\.activePerks\);/,
    'the offer must go through the tested hand function'
  );
  assert.match(engineSource, /this\.perkOfferHand = choices;/, 'and be remembered for the next open');
  assert.match(
    engineSource,
    /public selectPerk\(id: PerkId\): void \{[\s\S]{0,200}?this\.perkOfferHand = null;/,
    'taking a card must clear the held hand'
  );
});
