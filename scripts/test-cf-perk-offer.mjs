import assert from 'node:assert/strict';
import test from 'node:test';
import { readSource } from './lib-repo-source.mjs';

/**
 * Crownfall's perk picker was dead the same way Last Stand's was: the offer existed and nothing
 * called it (commit 6a8ce94). This is Last Stand's fix (#106) ported: the engine raises a flag
 * from the kill path through the shared ladder in src/game/perkOffer.ts, the HUD shows a chip,
 * and only the player's tap opens the picker. The ladder itself is covered by test-perk-offer.mjs.
 */

const engine = await readSource('src/games/crownfall/CrownfallEngine.ts');
const game = await readSource('src/games/crownfall/CrownfallGame.tsx');

test('the engine uses the shared, tested ladder rather than its own', () => {
  assert.match(engine, /import \{ offerHand, perkOfferDue, perksExhausted \} from '\.\.\/\.\.\/game\/perkOffer';/);
  assert.doesNotMatch(engine, /sort\(\(\) => Math\.random\(\) - 0\.5\)/, 'the biased comparator shuffle must be gone');
});

test('a kill raises the flag once a drop is owed and there is a card to deal', () => {
  const kill = engine.indexOf('this.kills += 1;');
  assert.ok(kill > 0, 'the kill path must exist');
  const after = engine.slice(kill, kill + 500);
  assert.match(after, /perkOfferDue\(this\.rankKills, this\.perkOffersTaken\) && !perksExhausted\(CF_PERKS, this\.activePerks\)/);
  assert.match(after, /this\.perkOfferPending = true;/);
});

test('the engine never opens the picker itself: nothing pauses from the kill path', () => {
  const kill = engine.indexOf('this.kills += 1;');
  assert.doesNotMatch(engine.slice(kill, kill + 500), /offerPerkChoices\(|this\.paused = true/);
  assert.doesNotMatch(engine, /this\.onPerkChoices\(/, 'no code path may push a modal at the player');
});

test('opening deals one hand per drop and pauses; taking one resumes and counts', () => {
  assert.match(engine, /public offerPerkChoices\(\): PerkDef\[\] \| null \{/);
  assert.match(engine, /offerHand\(this\.perkOfferHand, CF_PERKS, this\.activePerks\)/);
  assert.match(engine, /this\.perkOfferHand = choices;\s+this\.paused = true;/);
  const select = engine.slice(engine.indexOf('public selectPerk(id: PerkId): void {'));
  assert.match(select.slice(0, 400), /this\.perkOfferPending = false;\s+this\.perkOffersTaken \+= 1;\s+this\.perkOfferHand = null;/);
});

test('a new run starts the ladder from zero', () => {
  assert.match(engine, /this\.activePerks\.clear\(\);\s+this\.perkOffersTaken = 0;\s+this\.perkOfferPending = false;\s+this\.perkOfferHand = null;/);
});

test('the HUD carries the flag and the screen renders the chip from it', () => {
  assert.match(engine, /perkReady: boolean;/);
  assert.match(engine, /perkReady: this\.perkOfferPending && !this\.runEnded,/);
  assert.match(game, /import \{ PerkDrop \} from '\.\.\/last-stand\/PerkDrop';/);
  assert.match(game, /<PerkDrop\s+ready=\{hud\.perkReady\}/);
  assert.match(game, /engine=\{engineRef\.current\}/);
  assert.match(game, /pickerCopy=\{\{ badgeEn: 'ROYAL BOON'/, 'the picker must not say Last Stand\'s tactical supply drop');
});
