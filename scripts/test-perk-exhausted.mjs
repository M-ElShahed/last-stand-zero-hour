import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { codeOnly, readSource } from './lib-repo-source.mjs';

/**
 * The empty supply chip.
 *
 * Mahmoud: the supply drop "sometimes does not appear". It did appear - with nothing in it. Once a
 * player owns every perk, the hand is empty, so opening the chip closed it again, and because
 * `perkOffersTaken` never advanced for a hand nobody took, the next kill raised the flag again. The
 * chip came back, empty, for the rest of the run.
 */
async function load(relPath) {
  const source = await readSource(relPath);
  const out = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const offer = await load('src/game/perkOffer.ts');
const pool = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

test('the pool is exhausted only when every card is owned', () => {
  assert.equal(offer.perksExhausted(pool, []), false);
  assert.equal(offer.perksExhausted(pool, ['a', 'b']), false);
  assert.equal(offer.perksExhausted(pool, ['a', 'b', 'c']), true);
  assert.equal(offer.perksExhausted(pool, ['a', 'b', 'c', 'something-else']), true, 'owning extra ids does not un-exhaust it');
});

test('an exhausted pool deals nothing, which is why the flag must stay down', () => {
  assert.deepEqual(offer.pickPerkChoices(pool, ['a', 'b', 'c']), []);
  assert.deepEqual(offer.pickPerkChoices(pool, ['a']).length, 2, 'and a pool with cards left still deals');
});

test('the kill handler asks whether anything is left before raising the flag', async () => {
  const rig = codeOnly(await readSource('src/game/GameEngine.ts'));
  assert.match(rig, /perksExhausted\(PERKS, this\.activePerks\)/, 'the drop is raised without asking whether the pool has cards');
  assert.match(rig, /perkOfferDue\(this\.kills, this\.perkOffersTaken\)/, 'and the ladder is still what decides when');
});

test('opening an empty hand clears the dealt hand as well as the flag', async () => {
  const source = await readSource('src/game/GameEngine.ts');
  const body = source.slice(source.indexOf('public offerPerkChoices'), source.indexOf('public offerPerkChoices') + 900);
  assert.match(body, /this\.perkOfferPending = false/, 'the flag stays up, so the chip returns');
  assert.match(body, /this\.perkOfferHand = null/, 'a stale hand would be offered again on the next drop');
});
