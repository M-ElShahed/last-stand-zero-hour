import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

/**
 * The gate panel in the player's language, both halves.
 *
 * #110 fixed the hero perk and the squad label; the rest of the panel stayed English - `FIRE RATE`,
 * `DAMAGE`, `READY`, `LOCKED · SHOOT`, and the floating `LOCKED · SHOOT IT`. Mahmoud plays in Arabic,
 * so an Arabic run read Arabic on the HUD and English on the gates. This holds the panel to the same
 * standard the perk line is held to: every label exists in both languages, and the engine asks for it
 * in the language it is drawing in rather than a literal.
 */

const require = createRequire(new URL('../package.json', import.meta.url));
const ts = (await import('typescript')).default;

const moduleUrl = async (relPath) => {
  const file = fileURLToPath(new URL(`../${relPath}`, import.meta.url));
  const out = ts.transpileModule(await readFile(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
};

// fileURLToPath rather than `readFile(new URL(...))` and no `.pathname`: both are the Windows
// portability traps the harness lint rejects, and this file must not arrive as a new violation.
const copy = await moduleUrl('src/game/gateCopy.ts');
const engine = (
  await readFile(fileURLToPath(new URL('../src/game/GameEngine.ts', import.meta.url)), 'utf8')
).replace(/\r\n/g, '\n');
const arabic = /[\u0600-\u06FF]/;

test('every panel label exists in both languages, and the Arabic is written', () => {
  const keys = copy.gateCopyKeys();
  assert.ok(keys.length >= 12, `the panel has ${keys.length} labels; a missing one means a label was added in English only`);
  for (const key of keys) {
    const en = copy.gateText(key, false);
    const ar = copy.gateText(key, true);
    assert.ok(en.length > 0, `${key} has no English`);
    assert.ok(ar.length > 0, `${key} has no Arabic`);
    assert.notEqual(ar, en, `${key} is the same in both languages, so the Arabic was never written`);
    assert.match(ar, arabic, `${key} Arabic contains no Arabic characters: ${ar}`);
  }
});

test('the engine asks for the label in the language it is drawing in', () => {
  // Each call site by name, because "it is imported" is not "it is used at every site" - the defect
  // that has recurred all day.
  for (const site of [
    /let subText = gateText\('fireRate', isAr\);/,
    /stateText = locked \? gateText\('lockedShoot', isAr\) : gateText\('ready', isAr\);/,
    /subText = gateText\('damage', isAr\);/,
    /subText = gateText\('medkit', isAr\);/,
    /bigText = value >= 0 \? gateText\('active', isAr\) : `\$\{value\}`;/,
    /subText = gateText\('blastAmmo', isAr\);/,
    /bigText = value >= 0 \? gateText\('trapDamage', isAr\) : `\$\{gateText\('trap', isAr\)\} \$\{value\}`;/,
    /subText = value >= 0 \? gateText\('jackpot', isAr\) : gateText\('jam', isAr\);/,
    /gateText\('lockedShootIt', this\.language === 'ar'\),/,
  ]) {
    assert.match(engine, site, `a panel label still does not go through gateText: ${site}`);
  }
});

test('no English-only panel label is left behind', () => {
  // The floating text and the panel both had literals. A literal that survives is the one a player in
  // Arabic reads in English, and it is invisible to every other test in the suite.
  for (const literal of ['FIRE RATE', 'BLAST AMMO', 'LOCKED · SHOOT', 'JACKPOT!', 'MEDKIT', 'READY', 'DAMAGE']) {
    assert.doesNotMatch(
      engine,
      new RegExp(`'${literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`),
      `the literal '${literal}' is still drawn somewhere`
    );
  }
});
