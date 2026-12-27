import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadTs(relPath) {
  const source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

const tacticalMod = await loadTs('../src/game/tacticalDirector.ts');
const ammoMod = await loadTs('../src/game/weaponAmmo.ts');
const rawLaneCombat = await readFile(new URL('../src/game/laneCombat.ts', import.meta.url), 'utf8');

// Inline resolved tactical/ammo dependencies so transpileModule runs cleanly in Node without bundler aliases.
const patchedSource = rawLaneCombat
  .replace(/import \{[^}]+\} from '\.\/tacticalDirector';/, '')
  .replace(/import \{[^}]+\} from '\.\/weaponAmmo';/, '');

const wrappedSource = `
const { calculateTacticalProfile, chooseTacticalEnemy } = globalThis.__coreLoopDeps.tactical;
const { ammoConfigFor, consumeRound, createAmmoState, startReload, tickAmmo } = globalThis.__coreLoopDeps.ammo;
${patchedSource}
`;

globalThis.__coreLoopDeps = { tactical: tacticalMod, ammo: ammoMod };
const laneCombatJs = ts.transpileModule(wrappedSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const mod = await import(`data:text/javascript;base64,${Buffer.from(laneCombatJs).toString('base64')}`);

test('enemies commit to their lane ahead of PLAYER_Z and stop lateral tracking', () => {
  const committed = mod.computeZombieLaneStepX({
    currentX: -1.8,
    playerX: 2.2,
    distZ: mod.LANE_COMMIT_DIST_Z - 0.5,
    type: 'runner',
    moveDt: 0.25,
  });
  assert.equal(committed, -1.8, 'once inside commitment distance, enemy stays locked in its lane');

  const farApproach = mod.computeZombieLaneStepX({
    currentX: -1.8,
    playerX: 2.2,
    distZ: mod.LANE_COMMIT_DIST_Z + 8,
    type: 'runner',
    moveDt: 0.25,
  });
  assert.ok(farApproach > -1.8, 'far approach may still drift gently into an approach lane');
});

test('contact, bloater blast, and charger envelopes are cleanly dodgeable by shifting lanes', () => {
  assert.equal(mod.isLaneBreachHit(0, 0.2, 0.1, 0.68), true, 'same lane contacts');
  assert.equal(mod.isLaneBreachHit(1.8, 0.2, 0.1, 0.68), false, 'adjacent lane dodges contact');

  assert.equal(mod.isBloaterBlastHit(0, 0.3, 1.5), true, 'same lane catches bloater blast');
  assert.equal(mod.isBloaterBlastHit(1.9, 0.3, 1.5), false, 'adjacent lane dodges bloater blast');

  assert.equal(mod.isChargerHit(-1.8, -1.6, 0.2), true, 'same lane catches charger smash');
  assert.equal(mod.isChargerHit(0.2, -1.6, 0.2), false, 'adjacent lane dodges charger smash');
});

test('firing corridor is strictly narrower than full road width at combat range', () => {
  const longHalf = mod.allowedFiringHalfWidth(18, 0.68);
  assert.ok(longHalf < mod.ROAD_LANE_HALF_WIDTH - 1.2, 'cannot snipe opposite outer lane from dead center');
});

test('Cairo Stage 1 deterministic simulation: stationary player loses while dodging player clears (AR 24-mag & Shotgun 8-mag)', () => {
  for (const weaponId of ['ar_m4', 'sg_m870']) {
    const stationary = mod.simulateCairoRun('stationary', weaponId);
    const dodging = mod.simulateCairoRun('dodging', weaponId);

    assert.equal(
      stationary.victory,
      false,
      `[${weaponId}] expected stationary player to lose, got hp=${stationary.hpRemaining} at ${stationary.elapsedSec}s`
    );
    assert.ok(
      stationary.chargerHitsTaken + stationary.breaches >= 3,
      `[${weaponId}] stationary player fails from real charger/lane threats (chargers=${stationary.chargerHitsTaken}, breaches=${stationary.breaches})`
    );
    assert.ok(stationary.reloads >= 1, `[${weaponId}] stationary run encounters real magazine reloads`);

    assert.equal(
      dodging.victory,
      true,
      `[${weaponId}] expected dodging player to win, died at ${dodging.elapsedSec}s (hp=${dodging.hpRemaining})`
    );
    assert.ok(dodging.hpRemaining > 0, `[${weaponId}] dodging player finishes Cairo alive`);
    assert.equal(dodging.chargerHitsTaken, 0, `[${weaponId}] dodging player sidesteps every Charger beam`);
  }
});

const telemetryMod = await loadTs('../src/telemetry.ts');
const engineSource = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

test('gameplay & FPS telemetry record city lifecycle and p50/p10 frame stats cleanly', () => {
  telemetryMod.clearGameplayEvents();
  telemetryMod.trackCityStart({ cityId: 'campaign_s1', attemptNumber: 1, heroCount: 1, loadoutPower: 110 });
  telemetryMod.trackCityDeath({
    cityId: 'campaign_s1',
    progressPct: 62,
    causeOfDeath: 'DODGE LANE',
    heroCount: 1,
    durationSec: 29,
    coinsRetained: 58,
  });
  telemetryMod.trackCityClear({
    cityId: 'campaign_s1',
    attemptCount: 2,
    durationSec: 47,
    remainingHpPct: 65,
    coinsEarned: 132,
  });

  const events = telemetryMod.getGameplayEvents();
  assert.equal(events.length, 3);
  assert.equal(events[0].type, 'city_start');
  assert.equal(events[1].type, 'city_death');
  assert.equal(events[1].coinsRetained, 58);
  assert.equal(events[2].type, 'city_clear');

  const sampler = new telemetryMod.FpsSampler(20);
  for (let i = 0; i < 10; i++) sampler.recordFrameDt(1 / 60);
  for (let i = 0; i < 5; i++) sampler.recordFrameDt(1 / 30);
  const summary = sampler.getSummary();
  assert.equal(summary.sampleCount, 15);
  assert.equal(summary.p50Fps, 60);
  assert.equal(summary.p10Fps, 30);
});

test('defeat retains 60% stage gold while GameEngine wires VFX & FpsSampler cleanly', () => {
  assert.ok(engineSource.includes('ParticleBurstPool'), 'GameEngine must wire ParticleBurstPool');
  assert.ok(engineSource.includes('GroundDecalPool'), 'GameEngine must wire GroundDecalPool');
  assert.ok(engineSource.includes('HitStopController'), 'GameEngine must wire HitStopController');
  assert.ok(engineSource.includes('CameraShakeController'), 'GameEngine must wire CameraShakeController');
  assert.ok(engineSource.includes('FpsSampler'), 'GameEngine must wire FpsSampler');
  assert.ok(engineSource.includes('stage.rewardGold * replayMult * 0.6'), 'defeat must retain 60% of stage coins');
});

