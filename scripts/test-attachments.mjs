import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadBundledTs(relPath) {
  let source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  if (source.includes('../shared/data/platformData')) {
    const platSrc = await readFile(new URL('../src/shared/data/platformData.ts', import.meta.url), 'utf8');
    const platOut = ts.transpileModule(platSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const platUrl = `data:text/javascript;base64,${Buffer.from(platOut).toString('base64')}`;
    source = source.replace(/['"]\.\.\/shared\/data\/platformData['"]/g, JSON.stringify(platUrl));
  }
  if (source.includes('./cities')) {
    const citiesSrc = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
    const citiesOut = ts.transpileModule(citiesSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const citiesUrl = `data:text/javascript;base64,${Buffer.from(citiesOut).toString('base64')}`;
    source = source.replace(/['"]\.\/cities['"]/g, JSON.stringify(citiesUrl));
  }
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

const dataMod = await loadBundledTs('../src/game/data.ts');
const ammoMod = await loadBundledTs('../src/game/weaponAmmo.ts');

let attSrc = await readFile(new URL('../src/game/attachments.ts', import.meta.url), 'utf8');
const dataTranspiled = await (async () => {
  let s = await readFile(new URL('../src/game/data.ts', import.meta.url), 'utf8');
  const platSrc = await readFile(new URL('../src/shared/data/platformData.ts', import.meta.url), 'utf8');
  const platOut = ts.transpileModule(platSrc, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const platUrl = `data:text/javascript;base64,${Buffer.from(platOut).toString('base64')}`;
  const citiesSrc = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
  const citiesOut = ts.transpileModule(citiesSrc, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const citiesUrl = `data:text/javascript;base64,${Buffer.from(citiesOut).toString('base64')}`;
  s = s
    .replace(/['"]\.\.\/shared\/data\/platformData['"]/g, JSON.stringify(platUrl))
    .replace(/['"]\.\/cities['"]/g, JSON.stringify(citiesUrl));
  const out = ts.transpileModule(s, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return `data:text/javascript;base64,${Buffer.from(out).toString('base64')}`;
})();
const ammoUrl = `data:text/javascript;base64,${Buffer.from(
  ts.transpileModule(await readFile(new URL('../src/game/weaponAmmo.ts', import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText
).toString('base64')}`;

attSrc = attSrc
  .replace(/['"]\.\/data['"]/g, JSON.stringify(dataTranspiled))
  .replace(/['"]\.\/weaponAmmo['"]/g, JSON.stringify(ammoUrl));
const attOut = ts.transpileModule(attSrc, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const att = await import(`data:text/javascript;base64,${Buffer.from(attOut).toString('base64')}`);

test('empty attachment levels resolve to 1.0 multipliers across all stats', () => {
  const mult = att.attachmentMultipliers({});
  assert.deepEqual(mult, { magMult: 1, reloadMult: 1, damageMult: 1 });
});

test('AR attachment progression matches tier 1-3 magazine, reload, and damage tables', () => {
  const ar = dataMod.getWeaponById('ar_m4');

  const m1 = att.getAmmoConfigWithAttachments('ar_m4', { magazine: 1 });
  const m2 = att.getAmmoConfigWithAttachments('ar_m4', { magazine: 2 });
  const m3 = att.getAmmoConfigWithAttachments('ar_m4', { magazine: 3 });
  assert.equal(m1.magazineSize, 28);
  assert.equal(m2.magazineSize, 33);
  assert.equal(m3.magazineSize, 39);
  assert.equal(m1.reloadSec, 1.71);
  assert.equal(m2.reloadSec, 1.558);
  assert.equal(m3.reloadSec, 1.425);

  assert.equal(att.getWeaponDamageWithAttachments(ar, 1, { tactical: 1 }), 20);
  assert.equal(att.getWeaponDamageWithAttachments(ar, 1, { tactical: 2 }), 21);
  assert.equal(att.getWeaponDamageWithAttachments(ar, 1, { tactical: 3 }), 23);
});

test('attachment purchases enforce sequential tiers, block duplicates, and guard insufficient gold', () => {
  const skip = att.purchaseAttachmentTier(2000, {}, 'magazine', 2);
  assert.equal(skip.ok, false);
  assert.equal(skip.reason, 'locked_tier');
  assert.equal(skip.gold, 2000);

  const broke = att.purchaseAttachmentTier(250, {}, 'tactical', 1);
  assert.equal(broke.ok, false);
  assert.equal(broke.reason, 'insufficient_gold');
  assert.equal(broke.gold, 250);

  const buy1 = att.purchaseAttachmentTier(1000, {}, 'magazine', 1);
  assert.equal(buy1.ok, true);
  assert.equal(buy1.gold, 700);
  assert.equal(buy1.levels.magazine, 1);

  const dup = att.purchaseAttachmentTier(700, buy1.levels, 'magazine', 1);
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'already_owned');
  assert.equal(dup.gold, 700);
});

test('tactical DPS burst gain stays <= 1.25x and sustained cycle ratios are verified across all weapons', () => {
  const maxLevels = { magazine: 3, tactical: 3 };
  for (const w of dataMod.WEAPONS) {
    const baseAmmo = ammoMod.ammoConfigFor(w.id);
    const t3Ammo = att.getAmmoConfigWithAttachments(w.id, maxLevels);
    const baseDmg = dataMod.getEffectiveWeaponDamage(w, 1);
    const t3Dmg = att.getWeaponDamageWithAttachments(w, 1, maxLevels);

    const burstGain = t3Dmg / baseDmg;
    assert.ok(burstGain <= 1.25, `${w.id} burst gain ${burstGain.toFixed(3)} exceeds 1.25x`);

    const baseSustained = (baseAmmo.magazineSize * baseDmg * w.pellets) / (baseAmmo.magazineSize / w.fireRate + baseAmmo.reloadSec);
    const t3Sustained = (t3Ammo.magazineSize * t3Dmg * w.pellets) / (t3Ammo.magazineSize / w.fireRate + t3Ammo.reloadSec);
    assert.ok(t3Sustained > baseSustained, `${w.id} T3 sustained DPS must improve over base`);
  }
});
