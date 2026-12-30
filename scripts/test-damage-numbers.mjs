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

test('what the player needs to know first wins', () => {
  assert.equal(damageElementFor({ blocked: true, crit: true }), 'shield', 'a blocked hit is a blocked hit');
  assert.equal(damageElementFor({ crit: true, burning: true }), 'crit', 'a crit outranks the element');
  assert.equal(damageElementFor({ burning: true }), 'fire');
  assert.equal(damageElementFor({ acid: true }), 'acid');
  assert.equal(damageElementFor({ explosive: true }), 'explosive');
  assert.equal(damageElementFor({}), 'physical');
});

test('a crit still prints its bang', () => {
  const crit = damageNumberStyle('crit');
  assert.equal(crit.suffix, '!');
  assert.equal(crit.big, true);
  assert.equal(damageNumberStyle('physical').suffix, '');
});

test('the damage number in the engine is built from the element', () => {
  assert.match(engine, /const numberStyle = damageNumberStyle\(\s*damageElementFor\(\{/,
    'the number has to come from the element mapping');
  assert.match(engine, /`\$\{phaseAppliedDmg\}\$\{numberStyle\.suffix\}`/, 'with the suffix the style gives it');
  assert.match(engine, /numberStyle\.color,/, 'and its colour');
  // The gold toast keeps its own 0.5 s merge; damage numbers must not have taken it over.
  assert.match(engine, /if \(this\.elapsed - this\.lastKillGoldToastAt >= GOLD_TOAST_INTERVAL_SEC\) \{/,
    'the gold toast merge has to stay as it was');
});
