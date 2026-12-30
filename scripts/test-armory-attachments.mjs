import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { loadTsGraph } from './lib-load-ts.mjs';

// The Armory's purchase path imports the attachment rules, which import the weapon table, which
// imports the cities: load the real graph rather than a copy of the numbers.
const { mod: attachments } = await loadTsGraph('../src/game/attachments.ts');
const { mod: armory } = await loadTsGraph('../src/game/armoryAttachments.ts');
const { ATTACHMENT_COSTS } = attachments;
const { attachmentOffer, buyNextAttachmentTier } = armory;
const screen = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');

test('the button shows the price the cost table charges', () => {
  for (const slot of ['magazine', 'tactical']) {
    for (const tier of [0, 1, 2]) {
      const offer = attachmentOffer(slot, { [slot]: tier }, 0);
      assert.equal(offer.tier, tier);
      assert.equal(offer.nextCost, ATTACHMENT_COSTS[slot][tier], `${slot} tier ${tier} shows a price the table does not charge`);
      assert.equal(offer.maxed, false);
      assert.equal(offer.affordable, false, 'a player with no gold cannot afford anything');
    }
  }
});

test('a purchase through the real call site takes exactly the shown price and moves one tier', () => {
  const price = ATTACHMENT_COSTS.magazine[0];
  const start = { magazine: 0, tactical: 0 };
  const res = buyNextAttachmentTier(price + 500, start, 'magazine');
  assert.equal(res.ok, true, res.reason);
  assert.equal(res.gold, 500, 'the charge has to be the price the button showed');
  assert.equal(res.levels.magazine, 1);
  assert.equal(res.levels.tactical, 0, 'buying the magazine must not touch the tactical slot');

  const after = attachmentOffer('magazine', res.levels, res.gold);
  assert.equal(after.tier, 1);
  assert.equal(after.nextCost, ATTACHMENT_COSTS.magazine[1]);
});

test('no gold means no purchase and no change', () => {
  const start = { magazine: 1, tactical: 0 };
  const price = ATTACHMENT_COSTS.magazine[1];
  const res = buyNextAttachmentTier(price - 1, start, 'magazine');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'insufficient_gold');
  assert.equal(res.gold, price - 1);
  assert.equal(res.levels.magazine, 1);
});

test('the tiers stop at three and the last tier costs nothing', () => {
  const maxed = attachmentOffer('tactical', { tactical: 3 }, 100000);
  assert.equal(maxed.maxed, true);
  assert.equal(maxed.nextCost, null);
  assert.equal(maxed.affordable, false, 'a maxed slot is not an affordable one');
  const res = buyNextAttachmentTier(100000, { magazine: 0, tactical: 3 }, 'tactical');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'maxed');
  assert.equal(res.gold, 100000, 'a maxed slot must not charge');
  assert.equal(res.levels.tactical, 3);

  // And a level above three that somehow reached the profile is read back as three, not four.
  assert.equal(attachmentOffer('tactical', { tactical: 9 }, 100000).tier, 3);
});

test('tiers can only be bought in order', () => {
  let levels = { magazine: 0, tactical: 0 };
  let gold = 100000;
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const res = buyNextAttachmentTier(gold, levels, 'magazine');
    if (!res.ok) {
      assert.equal(res.reason, 'maxed');
      break;
    }
    levels = res.levels;
    gold = res.gold;
    seen.push(res.levels.magazine);
  }
  assert.deepEqual(seen, [1, 2, 3], 'each purchase advances exactly one tier');
  assert.equal(gold, 100000 - (ATTACHMENT_COSTS.magazine[0] + ATTACHMENT_COSTS.magazine[1] + ATTACHMENT_COSTS.magazine[2]));
});

test('two taps in the same tick both land', () => {
  // The Armory handler used to close over the render's profile, so the second tap in the same tick
  // computed from the pre-purchase state and overwrote the first: gold spent, tier gone.
  const start = { gold: 6000, attachmentLevels: { magazine: 0, tactical: 0 } };
  const first = buyNextAttachmentTier(start.gold, start.attachmentLevels, 'magazine');
  assert.equal(first.ok, true);
  const afterFirst = { gold: first.gold, attachmentLevels: first.levels };
  const second = buyNextAttachmentTier(afterFirst.gold, afterFirst.attachmentLevels, 'tactical');
  assert.equal(second.ok, true, second.reason);
  assert.deepEqual(second.levels, { magazine: 1, tactical: 1 }, 'both tiers have to survive');
  assert.equal(
    second.gold,
    start.gold - ATTACHMENT_COSTS.magazine[0] - ATTACHMENT_COSTS.tactical[0],
    'and both prices have to be charged'
  );

  // And the handler has to be the thing that makes that possible: it reads the live profile and
  // writes the result back before persisting.
  const handler = screen.slice(screen.indexOf('const handleBuyAttachment'));
  const body = handler.slice(0, handler.indexOf('\n  };'));
  assert.match(body, /const base = profileRef\.current;/, 'the handler must read the live profile');
  assert.match(body, /profileRef\.current = next;/, 'and update it before persisting');
  assert.match(body, /persistProfile\(next\)/, 'then persist that same profile');
});

test('the screen buys through this path, and the purchase reaches the showcase', () => {
  // The handler is the only place the Armory spends gold on an attachment.
  assert.match(screen, /const handleBuyAttachment = \(slot: AttachmentSlot\) => \{[\s\S]{0,400}buyNextAttachmentTier\(base\.gold, base\.attachmentLevels, slot\)/,
    'the handler has to buy through the shared function');
  assert.match(screen, /onClick=\{\(\) => handleBuyAttachment\(slot\)\}/, 'the button has to call the handler');
  assert.match(screen, /disabled=\{offer\.maxed \|\| !offer\.affordable \|\| saving\}/, 'the button has to be disabled when it cannot be bought');
  assert.match(screen, /\{offer\.maxed \? \(isAr \? 'أقصى' : 'MAX'\) : offer\.nextCost\}/, 'the price has to be on the button');
  // A purchase has to reach the engine: the profile carries the new levels, and the showcase
  // effect depends on them, so the model rebuilds before the next run.
  assert.match(screen, /attachmentLevels: res\.levels/, 'the purchase has to persist the new tiers');
  assert.match(screen, /engineRef\.current\?\.setAttachments\(profile\.attachmentLevels \|\| \{\}\)/, 'the engine has to be told');
  assert.match(screen, /\}, \[inCombat, profileReady, showcasedHero, showcasedWeapon, profile\.attachmentLevels\]\);/, 'and the showcase effect has to depend on them');
});

test('the purchase row is in the Armory tab, not in Heroes', () => {
  // The first version of this row shipped inside the Heroes block: the buttons existed, the wiring
  // test passed, and the Armory showed nothing. So the position is asserted, not just the presence.
  const armoryStart = screen.indexOf("{tab === 'armory' && (() => {");
  const passStart = screen.indexOf("{/* TAB: BATTLE PASS */}");
  const heroesStart = screen.indexOf("{tab === 'heroes' && (() => {");
  assert.ok(armoryStart > 0 && passStart > armoryStart && heroesStart > 0 && heroesStart < armoryStart);

  const inArmory = screen.slice(armoryStart, passStart);
  const inHeroes = screen.slice(heroesStart, armoryStart);
  assert.match(inArmory, /className="attachment-row"/, 'the attachment row has to be rendered inside the Armory tab');
  assert.ok(!inHeroes.includes('attachment-row'), 'and it must not be rendered in the Heroes tab');
});

test('the button text is readable on the gold button it sits on', () => {
  const lum = (hex) => {
    const v = hex.replace('#', '').match(/../g).map((h) => parseInt(h, 16) / 255);
    const c = v.map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  const goldRule = styles.slice(styles.indexOf('.mini-btn.gold {'));
  const goldBody = goldRule.slice(0, goldRule.indexOf('}'));
  // Only the gradient stops sit behind the text; the border colours are beside it, not under it.
  const gradient = (goldBody.match(/background:[^;]+;/) ?? [''])[0];
  const stops = gradient.match(/#[0-9a-fA-F]{6}/g) ?? [];
  assert.ok(stops.length >= 2, 'the gold button background has to be readable from the stylesheet');

  const block = styles.slice(styles.indexOf('.attachment-buy {'));
  const rule = block.slice(0, block.indexOf('.attachment-buy:disabled'));
  const colours = [...rule.matchAll(/color:\s*(#[0-9a-fA-F]{6})/g)].map((m) => m[1]);
  assert.ok(colours.length >= 3, 'the row declares its text colours explicitly');
  for (const colour of colours) {
    for (const stop of stops) {
      assert.ok(ratio(colour, stop) >= 4.5, `${colour} on ${stop} is ${ratio(colour, stop).toFixed(2)}:1, below AA`);
    }
  }
});

test('a maxed slot reads as a tier, not as the next one', () => {
  assert.match(screen, /offer\.maxed \? `T\$\{offer\.tier\}` : `\$\{offer\.tier\}→\$\{offer\.tier \+ 1\}`/,
    'a maxed slot must not advertise a tier it cannot buy');
});
