import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function transpileToUrl(relPath) {
  const source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return `data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`;
}

async function loadTs(relPath, replacements = []) {
  let source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  for (const [from, to] of replacements) source = source.split(from).join(to);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

const mod = await loadTs('../src/game/laneCombat.ts');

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

test('Ambush Chargers target nearest lane and block frontal stationary bursts until flanked', () => {
  assert.equal(mod.pickNearestAmbushLane(0), 0);
  assert.equal(mod.pickNearestAmbushLane(1.9), 2);
  assert.equal(mod.pickNearestAmbushLane(-1.8), -2);

  assert.equal(
    mod.isAmbushFrontalBlocked('approach', 0, 0),
    true,
    'stationary frontal shots during approach hit ambush rush armor'
  );
  assert.equal(
    mod.isAmbushFrontalBlocked('charging', 0.4, 0),
    true,
    'stationary frontal shots during rush still hit ambush armor'
  );
  assert.equal(
    mod.isAmbushFrontalBlocked('telegraph', 2.0, 0),
    false,
    'flanking from an adjacent dodge lane deals full unblocked damage'
  );
  assert.equal(
    mod.isAmbushFrontalBlocked('charging', 0, 0, true),
    false,
    'explosions ignore ambush frontal armor'
  );
  assert.equal(
    mod.isAmbushFrontalBlocked(undefined, 0, 0.3, false, 18),
    true,
    'ambush escorts also block frontal bursts while advancing down the lane'
  );
  assert.equal(
    mod.isAmbushFrontalBlocked(undefined, 2.0, 0.3, false, 18),
    false,
    'flanking from an adjacent lane hits ambush escorts at full damage'
  );
});

// telemetry.ts now imports the graphics settings for the run beacon, so that specifier has to
// resolve to a data URL like the other cross-module loads in this suite.
const graphicsSrc = await readFile(new URL('../src/platform/graphicsSettings.ts', import.meta.url), 'utf8');
const graphicsUrl = `data:text/javascript;base64,${Buffer.from(
  ts.transpileModule(graphicsSrc, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText
).toString('base64')}`;
const telemetryMod = await loadTs('../src/telemetry.ts', [
  ["from './platform/graphicsSettings'", `from '${graphicsUrl}'`],
]);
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

test('defeat retains 60% stage gold while GameEngine wires VFX & FpsSampler cleanly', async () => {
  assert.ok(engineSource.includes('ParticleBurstPool'), 'GameEngine must wire ParticleBurstPool');
  assert.ok(engineSource.includes('GroundDecalPool'), 'GameEngine must wire GroundDecalPool');
  assert.ok(engineSource.includes('HitStopController'), 'GameEngine must wire HitStopController');
  assert.ok(engineSource.includes('CameraShakeController'), 'GameEngine must wire CameraShakeController');
  assert.ok(engineSource.includes('FpsSampler'), 'GameEngine must wire FpsSampler');
  assert.ok(
    engineSource.includes('computeRunGold('),
    'run gold must come from the pure economy function, not an inline formula'
  );
  const economySource = await readFile(new URL('../src/game/economy.ts', import.meta.url), 'utf8');
  assert.ok(
    economySource.includes('REPLAY_GOLD_MULTIPLIER * 0.6'),
    'defeat must retain 60% of stage coins'
  );
});

test('Last Stand audio manifest points only to verified existing files under 1.5 MB total', async () => {
  const { statSync } = await import('node:fs');
  const packMod = await loadTs('../src/shared/audio/lastStandPack.ts');
  const entries = Object.entries(packMod.LAST_STAND_AUDIO_MANIFEST);
  assert.ok(entries.length >= 15, 'expected complete SFX + claim coins + ambience pack');
  assert.ok(entries.some(([id]) => id === 'ls_claim_coins'), 'must include ls_claim_coins');
  let totalBytes = 0;
  for (const [id, entry] of entries) {
    const cleanRel = String(entry.url).split('?')[0].replace(/^\//, '');
    const absUrl = new URL(`../public/${cleanRel}`, import.meta.url);
    const st = statSync(absUrl);
    assert.ok(st.size > 1000, `${id} (${cleanRel}) should be a real audio file (> 1 KB)`);
    totalBytes += st.size;
  }
  assert.ok(totalBytes < 1.5 * 1024 * 1024, `total audio pack (${totalBytes} B) must stay under 1.5 MB`);
});

test('deriveCampaignMapProgress syncs city status, stars, and boss selection from campaign profile', async () => {
  // worldProgress now asks the shared stage-access rule, so the loader has to resolve that
  // import the same way the other suites do: transpile it and point the specifier at a data URL.
  const starUrl = await transpileToUrl('../src/game/starRating.ts');
  const accessSource = (await readFile(new URL('../src/game/stageAccess.ts', import.meta.url), 'utf8')).replace(
    "from './starRating'",
    `from '${starUrl}'`
  );
  const accessUrl = `data:text/javascript;base64,${Buffer.from(
    ts.transpileModule(accessSource, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText
  ).toString('base64')}`;
  // worldProgress also derives its city list from the campaign data, so cities.ts has to
  // resolve too - that derivation is the whole point: no second hand-written list.
  const citiesUrl = await transpileToUrl('../src/game/cities.ts');
  const worldProg = await loadTs('../src/shared/map/worldProgress.ts', [
    ["from '../../game/stageAccess'", `from '${accessUrl}'`],
    ["from '../../game/cities'", `from '${citiesUrl}'`],
  ]);
  const fresh = worldProg.deriveCampaignMapProgress(1, {}, 1);
  assert.equal(fresh.cityStatuses.cairo, 'active');
  assert.equal(fresh.cityStatuses.alexandria, 'locked');
  assert.equal(fresh.selectedCityId, 'cairo');
  assert.equal(fresh.liberatedCount, 0);

  // Liberation now follows highestStage - the same field the launch guard reads - so the map and
  // the guard cannot disagree. Stars stay a rating and are still reported per city.
  const mid = worldProg.deriveCampaignMapProgress(3, { s1: 3, s2: 2 }, 3);
  assert.equal(mid.cityStatuses.cairo, 'liberated');
  assert.equal(mid.cityStatuses.alexandria, 'liberated');
  assert.equal(mid.cityStatuses.khartoum, 'active');
  assert.equal(mid.cityStatuses.johannesburg, 'locked');
  assert.equal(mid.cityStars.cairo, 3);
  assert.equal(mid.cityStars.alexandria, 2, 'stars are reported even when the city is behind the player');
  assert.equal(mid.liberatedCount, 2);

  const bossStage = worldProg.deriveCampaignMapProgress(5, { s1: 3, s2: 3, s3: 2, s4: 2 }, 5);
  assert.equal(bossStage.cityStatuses.nairobi, 'active');
  assert.equal(bossStage.selectedCityId, 'nairobi');

  // Chapter 1 is the full fifteen, so the map has to carry all fifteen and keep the last
  // stage reachable rather than stopping at the old five-city region.
  assert.equal(bossStage.totalCities, 15);
  assert.equal(bossStage.cityStatuses.cape_town, 'locked');
  const finale = worldProg.deriveCampaignMapProgress(15, {}, 15);
  assert.equal(finale.cityStatuses.cape_town, 'active');
  assert.equal(finale.selectedCityId, 'cape_town');
  assert.equal(finale.liberatedCount, 14);
});


test('a spitter aims its acid at the lane the player is actually in', async () => {
  const { readFile } = await import('node:fs/promises');
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  const spitterAt = engine.indexOf("if (z.type === 'spitter' && distZ > 3 && distZ < 28)");
  assert.ok(spitterAt > 0, 'the spitter attack block must exist');
  const block = engine.slice(spitterAt, spitterAt + 700);
  assert.ok(
    block.includes('const targetX = this.playerX;'),
    'the acid must land on the player lane, not a fixed or boss lane'
  );
  assert.ok(
    block.includes('targetPos: new THREE.Vector3(targetX, 0.2, targetZ)'),
    'and the projectile must actually use that lane'
  );
});

test('every frame is drawn from one place', async () => {
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  const direct = (engine.match(/this\.renderer\.render\(this\.scene, this\.camera\)/g) || []).length;
  // One inside renderScene(), and one deliberate one-pixel scissor draw that compiles shaders up front.
  assert.equal(direct, 2, `a direct render outside renderScene() is a frame an effect never sees (found ${direct})`);
  assert.match(engine, /private renderScene\(\): void \{/, 'the single entry point exists');
  assert.match(engine, /if \(this\.paused\) \{\s*this\.renderScene\(\);/, 'a paused frame is drawn through it');
  assert.match(engine, /this\.renderScene\(\);\s*return;\s*\}\s*\n\s*if \(this\.mode === 'combat'/, 'and so is the lobby');
});
