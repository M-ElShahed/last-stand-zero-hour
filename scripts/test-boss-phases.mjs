import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadTs(relPath) {
  let source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  if (source.includes('../shared/data/platformData')) {
    const platSrc = await readFile(new URL('../src/shared/data/platformData.ts', import.meta.url), 'utf8');
    const platOut = ts.transpileModule(platSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    source = source.replace(
      /['"]\.\.\/shared\/data\/platformData['"]/g,
      JSON.stringify(`data:text/javascript;base64,${Buffer.from(platOut).toString('base64')}`)
    );
  }
  if (source.includes('./cities')) {
    const citiesSrc = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
    const citiesOut = ts.transpileModule(citiesSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    source = source.replace(
      /['"]\.\/cities['"]/g,
      JSON.stringify(`data:text/javascript;base64,${Buffer.from(citiesOut).toString('base64')}`)
    );
  }
  if (source.includes('./data')) {
    const dataSrc = await readFile(new URL('../src/game/data.ts', import.meta.url), 'utf8');
    const platSrc = await readFile(new URL('../src/shared/data/platformData.ts', import.meta.url), 'utf8');
    const platOut = ts.transpileModule(platSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const citiesSrc = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
    const citiesOut = ts.transpileModule(citiesSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const cleanedData = dataSrc
      .replace(/['"]\.\.\/shared\/data\/platformData['"]/g, JSON.stringify(`data:text/javascript;base64,${Buffer.from(platOut).toString('base64')}`))
      .replace(/['"]\.\/cities['"]/g, JSON.stringify(`data:text/javascript;base64,${Buffer.from(citiesOut).toString('base64')}`));
    const dataOut = ts.transpileModule(cleanedData, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    source = source.replace(
      /['"]\.\/data['"]/g,
      JSON.stringify(`data:text/javascript;base64,${Buffer.from(dataOut).toString('base64')}`)
    );
  }
  if (source.includes('./weaponAmmo')) {
    const ammoSrc = await readFile(new URL('../src/game/weaponAmmo.ts', import.meta.url), 'utf8');
    const ammoOut = ts.transpileModule(ammoSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    source = source.replace(
      /['"]\.\/weaponAmmo['"]/g,
      JSON.stringify(`data:text/javascript;base64,${Buffer.from(ammoOut).toString('base64')}`)
    );
  }
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

const bossMod = await loadTs('../src/game/bossPhases.ts');
const dataMod = await loadTs('../src/game/data.ts');
const attMod = await loadTs('../src/game/attachments.ts');
const telemetryMod = await loadTs('../src/telemetry.ts');
const hazardSource = await readFile(new URL('../src/game/engine/GateHazardSystem.ts', import.meta.url), 'utf8');

test('liberation boss phases resolve contiguously across [0, 1] and disable age enrage', () => {
  assert.equal(bossMod.resolveBossPhase('liberation', 1.0).phase, 1);
  assert.equal(bossMod.resolveBossPhase('liberation', 0.61).phase, 1);
  assert.equal(bossMod.resolveBossPhase('liberation', 0.6).phase, 2);
  assert.equal(bossMod.resolveBossPhase('liberation', 0.31).phase, 2);
  assert.equal(bossMod.resolveBossPhase('liberation', 0.3).phase, 3);
  assert.equal(bossMod.resolveBossPhase('liberation', 0.0).phase, 3);

  for (const spec of bossMod.BOSS_PHASES.liberation) {
    assert.equal(spec.ageEnrage, false, 'liberation boss must never run age enrage timer');
    assert.ok(spec.telegraphSec >= bossMod.MIN_HIGH_DAMAGE_TELEGRAPH_SEC, 'telegraph >= 1.2s');
  }
});

test('single hit skipping two bands logs phases in order and returns final spec once', () => {
  const skip = bossMod.advanceBossPhaseTransition(1, 'liberation', 0.25);
  assert.deepEqual(skip.transitionedPhases, [2, 3]);
  assert.equal(skip.nextSpec.phase, 3);
  assert.equal(skip.nextSpec.escort, 'shielder');

  const noChange = bossMod.advanceBossPhaseTransition(3, 'liberation', 0.15);
  assert.deepEqual(noChange.transitionedPhases, []);
});

test('Stage 5 Liberation Boss HP exceeds 25s T2 single-target sustained DPS floor', () => {
  const t2 = { magazine: 2, tactical: 2 };
  const dpsValues = dataMod.WEAPONS.map((w) => {
    const ammo = attMod.getAmmoConfigWithAttachments(w.id, t2);
    const dmg = attMod.getWeaponDamageWithAttachments(w, 1, t2);
    return (ammo.magazineSize * dmg * w.pellets) / (ammo.magazineSize / w.fireRate + ammo.reloadSec);
  }).sort((a, b) => a - b);
  const medianDps = dpsValues[Math.floor(dpsValues.length / 2)];
  const bossHp = bossMod.stage5LiberationBossMaxHp();
  assert.ok(bossHp >= medianDps * 3, `Boss HP (${bossHp}) must be >= 3x median DPS (${medianDps.toFixed(1)})`);
  assert.ok(bossHp / medianDps >= 25, `Median T2 TTK (${(bossHp / medianDps).toFixed(1)}s) must prevent sub-25s kill`);
});

test('hazard circle timer and boss_phase telemetry satisfy >= 1.2s telegraph and event contract', () => {
  assert.ok(hazardSource.includes('timer: 1.2'), 'circle hazard telegraph must be >= 1.2s');
  telemetryMod.clearGameplayEvents();
  telemetryMod.trackBossPhase({ cityId: 'johannesburg', phase: 2, atSec: 48.2, hpRatio: 0.59 });
  const evs = telemetryMod.getGameplayEvents();
  assert.equal(evs.length, 1);
  assert.equal(evs[0].type, 'boss_phase');
  assert.equal(evs[0].cityId, 'johannesburg');
  assert.equal(evs[0].phase, 2);
});
