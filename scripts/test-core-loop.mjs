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

test('Cairo Stage 1 deterministic simulation: stationary player loses while dodging player clears', () => {
  const stationary = mod.simulateCairoRun('stationary');
  const dodging = mod.simulateCairoRun('dodging');

  assert.equal(stationary.victory, false, `expected stationary player to lose, got hp=${stationary.hpRemaining}`);
  assert.ok(
    stationary.rushHitsTaken + stationary.breaches >= 3,
    `stationary player must fail from lane threats (rush=${stationary.rushHitsTaken}, breaches=${stationary.breaches})`
  );

  assert.equal(dodging.victory, true, `expected dodging player to win, died at ${dodging.elapsedSec}s`);
  assert.ok(dodging.hpRemaining > 0, 'dodging player finishes Cairo with remaining HP');
  assert.equal(dodging.rushHitsTaken, 0, 'dodging player avoids all telegraphed lane rushes');
});
