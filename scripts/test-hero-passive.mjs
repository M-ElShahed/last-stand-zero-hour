import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { codeOnly, readSource, repoPath } from './lib-repo-source.mjs';

/**
 * The hero passive, in words, and the end of the bare `+2` on a squad gate.
 *
 * Mahmoud: "we added the hero gates and we did not remove the +2, and we did not know the passive of
 * each hero." The perk was real - `aggregateSquadPerks` has applied it since Wave 3B - and it was
 * written nowhere a player reads, so the choice a hero gate poses was a choice between names.
 *
 * The numbers in the labels come from `SQUAD_PERK_VALUES`, so a balance retune changes the text with
 * it. These tests check the relationship rather than the digits, and then check that the engine and
 * the lobby actually call the module - the wiring, which is what keeps going missing.
 */

async function loadTs(relPath, rewrite = []) {
  let source = await readFile(repoPath(relPath), 'utf8');
  for (const [from, to] of rewrite) source = source.split(from).join(to);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const url = `data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`;
  return { url, mod: await import(url) };
}

const rolesModule = await loadTs('../src/game/squadRoles.ts');
const roles = rolesModule.mod;
// A data: module cannot resolve a relative import, so the perk values are spliced in as the module
// that was just loaded - the labels still read the real constants, not copies of them.
const passiveModule = await loadTs('../src/game/heroPassive.ts', [["'./squadRoles'", `'${rolesModule.url}'`]]);
const passive = passiveModule.mod;
const engine = await readSource('../src/game/GameEngine.ts');
const lobby = await readSource('../src/games/last-stand/LastStandGame.tsx');

test('every hero with a squad perk has a line, and the line carries the real number', () => {
  const values = roles.SQUAD_PERK_VALUES;
  const sara = passive.heroPassive('sara');
  assert.ok(sara, 'Sara has a perk, so she needs a line');
  assert.ok(sara.en.includes(String(Math.round(values.saraHealShare * 100))), 'the share comes from the perk');
  assert.ok(sara.en.includes(String(values.saraIntervalSec)), 'and so does the interval');
  assert.ok(sara.ar.length > 0 && sara.ar !== sara.en, 'Arabic is written, not copied');

  for (const id of ['tarek', 'nour', 'elena', 'marcus']) {
    const line = passive.heroPassive(id);
    assert.ok(line && line.en.length > 0 && line.ar.length > 0, `${id} needs a line in both languages`);
  }
  assert.ok(passive.heroPassive('tarek').en.includes(String(Math.round(values.tarekBreachReduction * 100))));
  assert.ok(passive.heroPassive('nour').en.includes(String(Math.round(values.nourArmorShred * 100))));
  assert.ok(passive.heroPassive('elena').en.includes(String(Math.round(values.elenaSpecialBonus * 100))));
  assert.ok(
    passive.heroPassive('marcus').en.includes(String(Math.round(values.marcusSquadDamageBonus * 100))),
    'the commander\'s line reads his constant, so retuning it moves the text'
  );
});

test('the label follows the perk when the perk is retuned', async () => {
  // The weakness of a label test is that a hardcoded copy of the number passes it. So the perk is
  // changed in the module and the label has to change with it: if someone writes "+4% squad HP" as
  // a string, this fails the moment the balance moves, which is the only moment it matters.
  const retuned = await loadTs('../src/game/squadRoles.ts', [
    ['saraHealShare: 0.04', 'saraHealShare: 0.09'],
    ['marcusSquadDamageBonus: 0.1', 'marcusSquadDamageBonus: 0.25'],
  ]);
  const relabeled = await loadTs('../src/game/heroPassive.ts', [["'./squadRoles'", `'${retuned.url}'`]]);
  assert.match(relabeled.mod.heroPassive('sara').en, /9%/, 'the share in the label must come from the perk');
  assert.doesNotMatch(relabeled.mod.heroPassive('sara').en, /4%/, 'and not from a copy of the old number');
  assert.match(relabeled.mod.heroPassive('marcus').en, /25%/, 'the commander\'s label reads his constant too');
  assert.doesNotMatch(relabeled.mod.heroPassive('marcus').en, /10%/, 'and not a copy of the shipped number');
});

test('a hero with no line falls back to their ultimate, and every shipped hero now has one', () => {
  // Marcus used to be the fallback case: he had no squad perk, so the gate showed his ultimate rather
  // than a line that would have been a lie. The owner chose to give him one, so the fallback is now
  // proved on an id nobody ships, and every hero in the game is held to having a line.
  assert.equal(passive.heroPassive('nobody-ships-this'), null, 'an unknown hero has no line');
  assert.equal(passive.heroGateTrait('nobody-ships-this', 'AIRSTRIKE', 'ضربة جوية', false), 'AIRSTRIKE');
  assert.equal(passive.heroGateTrait('nobody-ships-this', 'AIRSTRIKE', 'ضربة جوية', true), 'ضربة جوية');
  for (const id of ['marcus', 'elena', 'tarek', 'sara', 'nour']) {
    assert.ok(passive.heroPassive(id), `${id} is a shipped hero, so the gate must not fall back for them`);
  }
  assert.match(passive.heroGateTrait('sara', 'X', 'Y', false), /squad HP/, 'a hero with a perk shows the perk');
});

test('the commander\'s effect has one name: the squad\'s damage', async () => {
  // The same effect was called "team" in the code and "squad" in both labels. One effect, one name,
  // in the three places it is written - otherwise a reader has to work out that the two are the same.
  const sources = {
    'squadRoles.ts': codeOnly(await readSource('../src/game/squadRoles.ts')),
    'heroPassive.ts': codeOnly(await readSource('../src/game/heroPassive.ts')),
    'GameEngine.ts': codeOnly(await readSource('../src/game/GameEngine.ts')),
  };
  for (const [name, source] of Object.entries(sources)) {
    assert.doesNotMatch(source, /teamDamage/i, `${name} still calls the squad's damage "team damage"`);
  }
  assert.match(passive.heroPassive('marcus').en, /squad damage/, 'the English line says squad');
  assert.match(passive.heroPassive('marcus').ar, /ضرر للفريق/, 'and the Arabic line says the same');
  assert.match(sources['GameEngine.ts'], /squadDamageMult/, 'the engine applies the effect the labels describe');
});

test('a squad gate without a named hero no longer prints a bare +2', () => {
  const label = passive.squadGateLabel(2, false);
  assert.notEqual(label.big, '+2', 'the number on its own told a player nothing');
  assert.match(label.big, /2/, 'the count is still there');
  assert.match(label.big, /MATE/, 'but it says what it counts');
  assert.match(label.sub, /5/, 'and the cap');
  assert.match(passive.squadGateLabel(1, true).big, /مقاتل/, 'Arabic has its own words');
});

test('the squad board shows the number the gate will apply, red or green', () => {
  // What shipped: -2, -1 and 0 all read `1 MATE`, so a board promising one person took two.
  for (const [value, big] of [[-2, '-2 MATE'], [-1, '-1 MATE'], [0, '0 MATE'], [1, '+1 MATE'], [2, '+2 MATE']]) {
    assert.equal(passive.squadGateLabel(value, false).big, big);
  }
  assert.match(passive.squadGateLabel(-2, true).big, /-2/, 'in Arabic too');
  assert.notEqual(passive.squadGateLabel(0, false).sub, passive.squadGateLabel(1, false).sub, 'and says what to do about it');
});

test('a hero gate whose lock is open gives the hero', async () => {
  const engine = await readSource('../src/game/GameEngine.ts');
  assert.match(engine, /if \(lock\.broken\) \{[^}]*gate\.value = Math\.max\(1, gate\.value\);/);
});

test('the gate panel draws the name, the lock state and the perk', () => {
  assert.match(engine, /import \{ heroGateTrait, squadGateLabel \} from '\.\/heroPassive';/);
  assert.match(engine, /subText = heroGateTrait\(gate\.heroId, hero\?\.ultimateEn \?\? '', hero\?\.ultimateAr \?\? '', isAr\);/);
  // #118 moved the panel copy into gateCopy.ts so the whole panel follows the language. The lock state
  // is still drawn - it just goes through gateText now, and this asserts that rather than the literal.
  assert.match(
    engine,
    /stateText = locked \? gateText\('lockedShoot', isAr\) : gateText\('ready', isAr\);/,
    'the lock state is still shown, in the player\'s language'
  );
  assert.match(engine, /const label = squadGateLabel\(value, isAr\);/, 'an unnamed squad gate goes through the label');
  assert.doesNotMatch(
    engine,
    /bigText = value >= 0 \? `\+\$\{Math\.max\(1, value\)\}` : `\$\{value\}`;/,
    'the old bare-number label must be gone, not shadowed'
  );
});

test('the lobby shows the perk next to the ultimate', () => {
  assert.match(lobby, /import \{ heroPassive \} from '\.\.\/\.\.\/game\/heroPassive';/);
  assert.match(lobby, /const passive = heroPassive\(h\.id\);/, 'the detail bar asks for the hero in front of the player');
  assert.match(lobby, /\{isAr \? passive\.ar : passive\.en\}/, 'and renders it in the player\'s language');
});

test('a long trait line shrinks to fit instead of running into the frame', () => {
  // Shihab's capture: "+30% damage vs specialists" reached the gate's side border at the old 22px
  // floor. The fitted-font helper steps the size down until the line fits; the floor is what decides
  // whether it can.
  // Beside the hero's card the trait takes two lines, each fitted on its own.
  assert.match(engine, /ctx\.font = fittedFont\(line, 30, 16\);/, 'the trait line may shrink to fit');
  assert.doesNotMatch(engine, /fittedFont\(subText, 25, 22\)/, 'the old floor is gone, not shadowed');
});

test('the board is drawn in the player\'s language, not in English always', () => {
  // Zaki's note on #110: both label calls passed a literal `false`, so an Arabic player read English
  // boards. The engine now carries the language and the panel reads it.
  assert.match(engine, /private language: 'ar' \| 'en' = 'en';/, 'the engine must hold the language');
  assert.match(
    engine,
    /const isAr = this\.language === 'ar';/,
    'the panel derives its language from the engine, not from a constant'
  );
  assert.match(
    engine,
    /heroGateTrait\(gate\.heroId, hero\?\.ultimateEn \?\? '', hero\?\.ultimateAr \?\? '', isAr\)/,
    'the trait line must receive the real language'
  );
  assert.match(engine, /squadGateLabel\(value, isAr\)/, 'and so must the squad label');
  assert.doesNotMatch(engine, /heroGateTrait\([^)]*, false\)/, 'the literal false must not come back');
  assert.doesNotMatch(engine, /squadGateLabel\(value, false\)/, 'nor on the squad label');
});

test('changing language repaints the boards already on the road', () => {
  // A setter that only stores the value leaves English boards on an Arabic screen until the next run:
  // the value changed and nothing used it, which is the defect this whole day has been about.
  assert.match(engine, /public setLanguage\(lang: 'ar' \| 'en'\): void \{/, 'the engine needs a language setter');
  assert.match(
    engine,
    /public setLanguage\(lang: 'ar' \| 'en'\): void \{[\s\S]{0,400}?for \(const gate of this\.gates\) \{\s*if \(!gate\.triggered\) this\.redrawGateCanvas\(gate\);/,
    'and it must repaint the gates that are still on the road'
  );
  assert.match(engine, /this\.language = params\.lang \?\? this\.language;/, 'a run starts in the language it was given');
  assert.match(
    lobby,
    /engineRef\.current\?\.setLanguage\(lang === 'ar' \? 'ar' : 'en'\);/,
    'the screen must tell the engine when the language changes'
  );
  assert.match(lobby, /startRun\(\{[\s\S]{0,900}?\n      lang,\n/, 'and pass it when a run starts');
});
