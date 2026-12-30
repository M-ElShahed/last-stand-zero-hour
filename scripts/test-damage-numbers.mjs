import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: numbers } = await loadTsGraph('../src/game/damageNumbers.ts');
const { damageNumberStyle, damageElementFor, DAMAGE_NUMBER_STYLES } = numbers;
const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

test('every element has a colour and a style', () => {
  for (const [element, style] of Object.entries(DAMAGE_NUMBER_STYLES)) {
    assert.match(style.color, /^#[0-9a-f]{6}$/i, `${element} has no colour`);
    assert.equal(typeof style.big, 'boolean');
    assert.equal(typeof style.suffix, 'string');
  }
});

test('the elements are told apart by colour', () => {
  const colours = Object.values(DAMAGE_NUMBER_STYLES).map((s) => s.color.toLowerCase());
  const unique = new Set(colours);
  assert.ok(unique.size >= colours.length - 1, 'only crit and phase may share a colour');
});

test('what the player needs to know first wins, and a crit is not what caused the damage', () => {
  assert.equal(damageElementFor({ blocked: true }), 'shield', 'a blocked hit is a blocked hit');
  assert.equal(damageElementFor({ phased: true }), 'phase');
  assert.equal(damageElementFor({ burning: true }), 'fire');
  assert.equal(damageElementFor({ acid: true }), 'acid');
  assert.equal(damageElementFor({ explosive: true }), 'explosive');
  assert.equal(damageElementFor({}), 'physical');
  // A crit is how hard the hit landed, not what caused it: it must not be able to mask the element.
  assert.equal(damageElementFor({ crit: true, acid: true }), 'acid');
  assert.equal(damageElementFor({ crit: true, burning: true }), 'fire');
  assert.equal(damageElementFor({ crit: true, explosive: true }), 'explosive');
});

test('an acid crit is acid, and the element survives a crit-chance of one', () => {
  // Elena's Bullet Time sets critChance to 1.0, so if a crit outranked the element every number in
  // the game would be amber for the whole ultimate.
  const acidCrit = damageNumberStyle('acid', true);
  assert.equal(acidCrit.color, DAMAGE_NUMBER_STYLES.acid.color);
  assert.equal(acidCrit.suffix, '!');
  assert.equal(acidCrit.big, true);
  const fireCrit = damageNumberStyle('fire', true);
  assert.equal(fireCrit.color, DAMAGE_NUMBER_STYLES.fire.color);
  // A crit on plain damage still reads as a crit.
  assert.equal(damageNumberStyle('physical', true).color, DAMAGE_NUMBER_STYLES.crit.color);
});

test('a crit still prints its bang', () => {
  const crit = damageNumberStyle('crit');
  assert.equal(crit.suffix, '!');
  assert.equal(crit.big, true);
  assert.equal(damageNumberStyle('physical').suffix, '');
});

test('the engine sends an element from more than one place, and none of them are dead', () => {
  // Static assertions on the engine, because the wiring is what broke: the functions were right and
  // nothing called them. Each of these is a call site that has to exist for the colour to appear.
  assert.match(engine, /damageZombie\(z, z\.hp \+ 1, true, 0, true, true, undefined, 'acid'\)/,
    'the bloater chain detonation has to be acid');
  assert.match(engine, /damageZombie\(z, 1, false, 0, true, true, undefined, 'burn'\)/,
    'a death by burning has to be fire');
  assert.match(engine, /damageZombie\(z, dmg, crit, knockback, ignoreShield, fromBarrel, undefined, 'explosive'\)/,
    'the AoE bridge has to be explosive');
  assert.match(engine, /const burning = element === 'burn' \|\| \(this\.activePerks\.has\('incendiary'\)/,
    'an incendiary hit has to read as fire without the caller naming it');
  // The element decision must happen before the shield branches, or those branches print their own
  // hardcoded colours and the shield and phase colours never come from the style table.
  const elementAt = engine.indexOf('const damageElement = damageElementFor({');
  const shieldBranchAt = engine.indexOf('if (shieldBlockedFull) {', elementAt - 2000);
  assert.ok(elementAt > 0 && shieldBranchAt > elementAt,
    'the element has to be decided before the branches that print it');
  assert.ok(!/#38bdf8'/.test(engine.slice(elementAt, elementAt + 1600)),
    'and the shield branch must not keep its own hardcoded colour');
});

test('the damage number in the engine is built from the element', () => {
  assert.match(engine, /const damageElement = damageElementFor\(\{/, 'the element has to be decided once');
  assert.ok(
    !/damageElementFor\(\{[^}]*crit/.test(engine),
    'crit must not be passed into the element decision - that is what hid acid and fire'
  );
  assert.match(engine, /const numberStyle = damageNumberStyle\(damageElement, crit\)/,
    'and the number has to come from it');
  assert.match(engine, /`\$\{phaseAppliedDmg\}\$\{numberStyle\.suffix\}`/, 'with the suffix the style gives it');
  assert.match(engine, /numberStyle\.color,/, 'and its colour');
  // The gold toast keeps its own 0.5 s merge; damage numbers must not have taken it over.
  assert.match(engine, /if \(this\.elapsed - this\.lastKillGoldToastAt >= GOLD_TOAST_INTERVAL_SEC\) \{/,
    'the gold toast merge has to stay as it was');
});
