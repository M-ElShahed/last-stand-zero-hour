import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { loadPlatformData } from './lib-load-ts.mjs';

async function loadTs(relPath) {
  let source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  if (source.includes('../shared/data/platformData')) {
    const { url: platUrl } = await loadPlatformData();
    source = source.replace(/['"]\.\.\/shared\/data\/platformData['"]/g, JSON.stringify(platUrl));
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
    const { url: platUrl } = await loadPlatformData();
    const citiesSrc = await readFile(new URL('../src/game/cities.ts', import.meta.url), 'utf8');
    const citiesOut = ts.transpileModule(citiesSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const cleanedData = dataSrc
      .replace(/['"]\.\.\/shared\/data\/platformData['"]/g, JSON.stringify(platUrl))
      .replace(/['"]\.\/cities['"]/g, JSON.stringify(`data:text/javascript;base64,${Buffer.from(citiesOut).toString('base64')}`));
    const dataOut = ts.transpileModule(cleanedData, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    source = source.replace(
      /['"]\.\/data['"]/g,
      JSON.stringify(`data:text/javascript;base64,${Buffer.from(dataOut).toString('base64')}`)
    );
  }
  if (source.includes('./platform/graphicsSettings')) {
    const gfxSrc = await readFile(new URL('../src/platform/graphicsSettings.ts', import.meta.url), 'utf8');
    const gfxOut = ts.transpileModule(gfxSrc, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    source = source.replace(
      /['"]\.\/platform\/graphicsSettings['"]/g,
      JSON.stringify(`data:text/javascript;base64,${Buffer.from(gfxOut).toString('base64')}`)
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
const engineSource = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
const hudSource = await readFile(new URL('../src/game/engine/HudBridge.ts', import.meta.url), 'utf8');
const uiSource = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

function simulateLiberationBossFight(dps) {
  const maxHp = bossMod.stage5LiberationBossMaxHp();
  const dt = 0.05;
  let hp = maxHp;
  let phase = 1;
  let phaseElapsedSec = 0;
  let shielded = false;
  let totalSec = 0;
  const phaseStartAt = { 1: 0 };
  const phaseDurations = {};
  let everCapped = false;

  while (hp > 0 && totalSec < 120) {
    totalSec += dt;
    phaseElapsedSec += dt;

    const preSpec = bossMod.resolveBossPhase('liberation', Math.max(0, hp / maxHp));
    if (shielded && phaseElapsedSec >= preSpec.smashIntervalSec) {
      shielded = false;
      if (preSpec.fromRatio > 0) {
        hp = Math.min(hp, Math.floor(maxHp * preSpec.fromRatio));
      }
    }

    const res = bossMod.applyBossDamageWithPhaseFloor({
      kind: 'liberation',
      phase,
      currentHp: hp,
      maxHp,
      rawDamage: dps * dt,
      phaseElapsedSec,
    });
    hp = res.nextHp;
    if (res.capped) {
      shielded = true;
      everCapped = true;
    }

    const transition = bossMod.advanceBossPhaseTransition(phase, 'liberation', Math.max(0, hp / maxHp));
    if (transition.transitionedPhases.length > 0) {
      phaseDurations[phase] = totalSec - phaseStartAt[phase];
      phase = transition.nextSpec.phase;
      phaseStartAt[phase] = totalSec;
      phaseElapsedSec = 0;
      shielded = false;
    }
  }
  phaseDurations[phase] = totalSec - phaseStartAt[phase];
  return { totalSec, phaseDurations, phasesSeen: Object.keys(phaseStartAt).map(Number), everCapped };
}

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

test('every weapon at T3 (and extreme burst) completes all 3 Liberation Boss smash cycles before kill', () => {
  const t3 = { magazine: 3, tactical: 3 };
  const minTotalCycleSec = bossMod.totalBossPhaseCycleSec('liberation');
  assert.equal(minTotalCycleSec, 16.0);

  for (const w of dataMod.WEAPONS) {
    const ammo = attMod.getAmmoConfigWithAttachments(w.id, t3);
    const dmg = attMod.getWeaponDamageWithAttachments(w, 1, t3);
    const sustainedDps = (ammo.magazineSize * dmg * w.pellets) / (ammo.magazineSize / w.fireRate + ammo.reloadSec);
    const sim = simulateLiberationBossFight(sustainedDps);

    assert.deepEqual(sim.phasesSeen, [1, 2, 3], `${w.id} T3 (${sustainedDps.toFixed(1)} DPS) must see all 3 phases`);
    assert.ok(
      sim.totalSec + 1e-6 >= minTotalCycleSec,
      `${w.id} T3 TTK (${sim.totalSec.toFixed(2)}s) must be >= total phase smash duration (${minTotalCycleSec}s)`
    );
    for (const spec of bossMod.BOSS_PHASES.liberation) {
      assert.ok(
        sim.phaseDurations[spec.phase] + 1e-6 >= spec.smashIntervalSec,
        `${w.id} T3 Phase ${spec.phase} (${sim.phaseDurations[spec.phase].toFixed(2)}s) must run full smash cycle (${spec.smashIntervalSec}s)`
      );
    }
    if (w.id.includes('shotgun')) {
      assert.equal(sim.everCapped, true, 'Shotgun T3 must hit phase floor instead of sub-16s melt');
    }
  }

  // Even a 10,000 DPS hyper-burst cannot skip any phase or shorten below 16.0s.
  const hyper = simulateLiberationBossFight(10000);
  assert.deepEqual(hyper.phasesSeen, [1, 2, 3]);
  assert.ok(hyper.totalSec + 1e-6 >= minTotalCycleSec);
});

test('phase HP cap triggers visible phase banner, shield feedback, and immediate telegraph in engine & HUD', () => {
  assert.ok(engineSource.includes('applyBossDamageWithPhaseFloor'), 'GameEngine must route boss damage through phase floor');
  assert.ok(engineSource.includes('bossPhaseShielded = true'), 'GameEngine must flag shield state on cap');
  assert.ok(engineSource.includes('bossBannerText'), 'GameEngine must set visible bossBannerText on phase shift/cap');
  assert.ok(hudSource.includes('bossPhaseShielded') && hudSource.includes('bossBanner'), 'HudBridge must expose phase shield + banner');
  assert.ok(uiSource.includes('hud.bossBanner') && uiSource.includes('hud.bossPhaseShielded'), 'LastStandGame HUD must show banner and shield state');
});

// --- Endless: a mini boss and a main boss are different fights -------------------------------

const bossPhases = await loadTs('../src/game/bossPhases.ts');

test('endless mini and main bosses differ in escort, not in cadence', () => {
  const mini = bossPhases.BOSS_PHASES.mini;
  const main = bossPhases.BOSS_PHASES.main;
  assert.equal(mini.length, 2, 'an endless boss keeps the two-phase shape the sector boss had');
  assert.equal(main.length, 2);
  assert.deepEqual(
    mini.map((p) => p.escort),
    ['none', 'runners'],
    'a mini boss brings runners once it is past half HP'
  );
  assert.deepEqual(
    main.map((p) => p.escort),
    ['runners', 'shielder'],
    'a main boss brings company from the start and a shielder for the last band'
  );
  for (let i = 0; i < mini.length; i += 1) {
    assert.equal(main[i].fromRatio, mini[i].fromRatio, 'the bands must line up');
    assert.equal(main[i].smashIntervalSec, mini[i].smashIntervalSec);
    assert.equal(main[i].telegraphSec, mini[i].telegraphSec);
    assert.equal(main[i].smashLanesPerCycle, mini[i].smashLanesPerCycle);
    assert.equal(main[i].moveSpeedMult, mini[i].moveSpeedMult);
  }
  assert.notDeepEqual(
    mini.map((p) => p.escort),
    main.map((p) => p.escort),
    'the two kinds must not read the same, or nothing was differentiated'
  );
});

test('an endless boss never falls back to the campaign escort-less sector table', () => {
  for (const kind of ['mini', 'main']) {
    for (const ratio of [1, 0.75, 0.5, 0.25, 0]) {
      const spec = bossPhases.resolveBossPhase(kind, ratio);
      assert.ok(spec, `${kind} must resolve at ${ratio}`);
    }
  }
  assert.equal(bossPhases.resolveBossPhase('mini', 0.9).escort, 'none');
  assert.equal(bossPhases.resolveBossPhase('mini', 0.4).escort, 'runners');
  assert.equal(bossPhases.resolveBossPhase('main', 0.9).escort, 'runners');
  assert.equal(bossPhases.resolveBossPhase('main', 0.4).escort, 'shielder');
});

test('the engine stamps the clock kind on an endless boss and reads it back', async () => {
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  assert.ok(
    engine.includes('boss.bossEndlessKind = event.kind;'),
    'the endless spawn must keep the kind the clock gave it'
  );
  assert.ok(
    engine.includes("return z.bossEndlessKind === 'main' ? 'main' : 'mini';"),
    'an endless boss must resolve to the endless phase table'
  );
  assert.equal(
    engine.includes("this.currentStage?.isChapterBoss ? 'liberation' : 'sector'"),
    true,
    'campaign bosses must keep their own tables'
  );
});

test('a boss escort is spawned when phase 1 begins, not only on a later transition', async () => {
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  const calls = engine.split('this.spawnBossEscort(').length - 1;
  assert.ok(
    calls >= 2,
    `the escort must be spawned from both the phase-1 setup and the transition branch (found ${calls} call sites)`
  );
  assert.ok(
    /const phaseOneZ = THREE\.MathUtils\.clamp\(z\.rig\.root\.position\.z \+ 2, -36, -22\);/.test(engine),
    'an endless boss spawns at z -42, so its phase-1 escort must be placed ahead of it, not at -22'
  );
  const initAt = engine.indexOf('const phaseOneZ');
  const firstSetAt = engine.indexOf('z.bossPhase === undefined');
  assert.ok(
    firstSetAt > 0 && initAt > firstSetAt && initAt - firstSetAt < 1200,
    'the phase-1 escort call must sit inside the block that first sets up the boss'
  );
});

test('the campaign boss tables keep their escorts', () => {
  const liberation = bossPhases.BOSS_PHASES.liberation.map((p) => p.escort);
  const sector = bossPhases.BOSS_PHASES.sector.map((p) => p.escort);
  assert.deepEqual(liberation, ['none', 'runners', 'shielder'], 'the chapter boss brings runners, then a shielder');
  assert.deepEqual(sector, ['none', 'none'], 'a sector boss brings nobody, which is what made endless need its own table');
});

test('no boss can be killed before its first attack, however hard it is hit', () => {
  // A strong account killed the mid-chapter boss before it reached the squad.
  for (const kind of ['sector', 'mini', 'main']) {
    const first = bossPhases.BOSS_PHASES[kind][0];
    const hit = (phase, phaseElapsedSec) =>
      bossPhases.applyBossDamageWithPhaseFloor({ kind, phase, currentHp: 1000, maxHp: 1000, rawDamage: 1e6, phaseElapsedSec });
    assert.equal(hit(1, first.smashIntervalSec - 0.1).nextHp, 501, `${kind} holds at half until it has attacked`);
    assert.ok(hit(1, first.smashIntervalSec).nextHp <= 0, `${kind} is not held after that`);
    assert.ok(hit(2, 0).nextHp <= 0, `${kind} has no second hold, so a strong squad stays fast`);
  }
});
