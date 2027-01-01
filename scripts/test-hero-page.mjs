import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';
import { readSource } from './lib-repo-source.mjs';

const { mod: dataMod } = await loadTsGraph('../src/game/data.ts');
const { HEROES, getEffectiveHeroHp, getEffectiveHeroDamageMult } = dataMod;
const { mod } = await loadTsGraph('../src/game/heroPage.ts');
const { heroPageStats, heroLevelGain } = mod;
const page = await readSource('src/components/HeroPage.tsx');
const screen = await readSource('src/games/last-stand/LastStandGame.tsx');

test('the page quotes the numbers the fight uses, not its own', () => {
  for (const hero of HEROES) {
    for (const level of [1, 4, 9]) {
      const stats = heroPageStats(hero, level);
      const hp = stats.find((s) => s.key === 'hp');
      const dmg = stats.find((s) => s.key === 'damage');
      assert.equal(hp.value, `${getEffectiveHeroHp(hero, level)}`, `${hero.id} at level ${level}: HP`);
      assert.equal(dmg.value, `×${getEffectiveHeroDamageMult(hero, level)}`, `${hero.id} at level ${level}: damage`);
    }
  }
});

test('every hero page has all four stats, in both languages', () => {
  for (const hero of HEROES) {
    const stats = heroPageStats(hero, 1);
    assert.deepEqual(stats.map((s) => s.key), ['hp', 'damage', 'crit', 'speed']);
    for (const s of stats) {
      assert.ok(s.ar && s.en, `${hero.id}: ${s.key} needs both languages`);
      assert.ok(s.value.length > 0);
    }
  }
});

test('the upgrade line says what the level buys', () => {
  for (const hero of HEROES) {
    const gain = heroLevelGain(hero, 2);
    assert.ok(gain.hp > 0, `${hero.id}: levelling has to buy something`);
    assert.match(gain.damage, /^0\.\d\d$|^0\.\d$/, `${hero.id}: the delta is unsigned and the screen adds the sign: ${gain.damage}`);
  }
});

test('the page shows the perk itself, not a tooltip', () => {
  assert.match(page, /hero-page-perk-text/, 'the perk has a block of its own');
  assert.match(page, /passive \? \(isAr \? passive\.ar : passive\.en\)/, 'and it is the engine\'s own words');
  assert.ok(!/title=\{[^}]*passive/.test(page), 'a perk behind a title attribute is the thing this replaces');
});

test('the heroes screen opens the page and passes the real profile values', () => {
  assert.match(screen, /const \[heroPageId, setHeroPageId\] = useState<HeroId \| null>\(null\);/);
  assert.match(screen, /<HeroPage\b/, 'the page has to be rendered');
  assert.match(screen, /passive=\{heroPassive\(hp\.id\)\}/, 'with the hero\'s own perk');
  assert.match(screen, /upgradeCost=\{hpUnlocked \? getUpgradeCost\(220, hpLevel\) : hp\.unlockCost\}/);
  assert.match(screen, /onUpgrade=\{\(\) => handleUnlockOrUpgradeHero\(hp\.id\)\}/, 'and the real upgrade handler');
  assert.match(screen, /setHeroPageId\(h\.id\)/, 'there is a visible way in from the heroes tab');
});
