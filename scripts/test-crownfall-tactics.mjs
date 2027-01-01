import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

async function loadTsModule(entry, deps = []) {
  const dir = await mkdtemp(join(tmpdir(), 'cf-tactics-'));
  const files = [entry, ...deps];
  for (const file of files) {
    const source = await readFile(new URL(`../src/games/crownfall/${file}.ts`, import.meta.url), 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    // Node ESM needs an explicit extension on relative imports.
    const patched = compiled.replace(/from '(\.\/[A-Za-z0-9_]+)'/g, "from '$1.js'");
    await writeFile(join(dir, `${file}.js`), patched, 'utf8');
  }
  return import(`file://${join(dir, `${entry}.js`)}`);
}

const tactics = await loadTsModule('CrownfallTactics');
const maps = await loadTsModule('mapLayouts', ['CrownfallTactics']);
const stageTowers = await loadTsModule('stageTowers', ['CrownfallTactics']);

const CF_STAGE_COUNT = 15;

test('every lane of every stage has a usable route that finishes at the keep approach', () => {
  for (let stage = 1; stage <= CF_STAGE_COUNT; stage++) {
    const layout = maps.getCfMapLayout(stage);
    // Stage 1 is the owner's reference board: one long winding road. Every other map splits the horde.
    assert.ok(layout.lanes.length >= (stage === 1 ? 1 : 2), `stage ${stage} has too few lanes`);
    for (let lane = 0; lane < layout.lanes.length; lane++) {
      const end = tactics.getRouteEndIndex(layout.routes, lane);
      assert.ok(end >= 5, `stage ${stage} lane ${lane} route is unexpectedly short`);
      const waypoint = tactics.getRouteWaypoint(layout.routes, lane, end);
      assert.ok(Number.isFinite(waypoint[0]) && Number.isFinite(waypoint[1]));
      assert.deepEqual(tactics.getRouteWaypoint(layout.routes, lane, end + 20), waypoint);
      // The lane must end in the courtyard in front of this stage's keep.
      assert.ok(
        Math.abs(waypoint[0] - layout.keep.x) <= 3,
        `stage ${stage} lane ${lane} ends at x=${waypoint[0]}, keep at ${layout.keep.x}`
      );
      assert.ok(
        Math.abs(waypoint[1] - (layout.keep.z - 1.9)) < 0.01,
        `stage ${stage} lane ${lane} ends at z=${waypoint[1]}, keep z=${layout.keep.z}`
      );
    }
  }
});

test('maps actually differ: lane count and keep position change across stages', () => {
  const laneCounts = new Set();
  const keepSpots = new Set();
  const layouts = [];
  for (let stage = 1; stage <= CF_STAGE_COUNT; stage++) {
    const layout = maps.getCfMapLayout(stage);
    laneCounts.add(layout.laneCount);
    keepSpots.add(`${layout.keep.x},${layout.keep.z}`);
    layouts.push(layout);
  }
  assert.deepEqual([...laneCounts].sort(), [1, 2, 3, 4], 'campaign should mix one winding road with 2, 3 and 4 lane maps');
  assert.ok(keepSpots.size >= 6, `keep should move between stages, got ${keepSpots.size} distinct spots`);
  // Neighbouring stages must not be the same battlefield with a new palette.
  for (let i = 1; i < layouts.length; i++) {
    const prev = layouts[i - 1];
    const curr = layouts[i];
    const sameShape = prev.laneCount === curr.laneCount && prev.keep.x === curr.keep.x && prev.keep.z === curr.keep.z;
    assert.ok(!sameShape, `stage ${i} and ${i + 1} share the same map shape`);
  }
});

test('every stage is deterministic and build pads stay off the lanes', () => {
  for (let stage = 1; stage <= CF_STAGE_COUNT; stage++) {
    const layout = maps.getCfMapLayout(stage);
    const again = maps.getCfMapLayout(stage);
    assert.equal(layout.routes.length, again.routes.length);
    assert.deepEqual(layout.routes[0], again.routes[0]);
    assert.deepEqual(
      layout.pads.map((p) => p.id),
      again.pads.map((p) => p.id)
    );

    assert.ok(layout.pads.length >= 6, `stage ${stage} has too few pads`);
    for (const pad of layout.pads) {
      assert.ok(Math.abs(pad.x) <= 7.4, `stage ${stage} pad ${pad.id} is outside the field`);
      // The barricade wall is meant to straddle the middle lane; every other pad must stay off the road.
      if (pad.kind === 'wall') continue;
      for (const lane of layout.lanes) {
        for (let i = 0; i <= tactics.getRouteEndIndex(layout.routes, layout.lanes.indexOf(lane)); i++) {
          const [wx, wz] = tactics.getRouteWaypoint(layout.routes, layout.lanes.indexOf(lane), i);
          const clearance = Math.hypot(wx - pad.x, wz - pad.z);
          assert.ok(clearance > lane.width / 2 + 0.6, `stage ${stage} pad ${pad.id} sits on a lane`);
        }
      }
    }
    // Pads never overlap each other.
    for (let i = 0; i < layout.pads.length; i++) {
      for (let j = i + 1; j < layout.pads.length; j++) {
        const a = layout.pads[i];
        const b = layout.pads[j];
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 2.3, `stage ${stage} pads ${a.id}/${b.id} overlap`);
      }
    }
  }
});

test('spawn positions map to the lane that owns them', () => {
  const layout = maps.getCfMapLayout(1);
  layout.lanes.forEach((lane, index) => {
    assert.equal(tactics.getRouteLaneIndex(layout.routes, lane.entryX), index);
  });
});

test('mid-field spawns pick a forward waypoint instead of routing back to spawn', () => {
  for (let stage = 1; stage <= CF_STAGE_COUNT; stage++) {
    const layout = maps.getCfMapLayout(stage);
    for (let lane = 0; lane < layout.lanes.length; lane++) {
      const probeZ = layout.keep.z - 4.5;
      const idx = tactics.getNearestForwardWaypointIndex(layout.routes, lane, layout.keep.x, probeZ);
      const [, wpZ] = tactics.getRouteWaypoint(layout.routes, lane, idx);
      assert.ok(
        wpZ >= probeZ - 0.5,
        `stage ${stage} lane ${lane} chosen waypoint Z (${wpZ}) should not backtrack behind ${probeZ}`
      );
    }
  }
});

test('route progress increases monotonically along every lane regardless of waypoint count', () => {
  for (let stage = 1; stage <= CF_STAGE_COUNT; stage++) {
    const layout = maps.getCfMapLayout(stage);
    for (let lane = 0; lane < layout.lanes.length; lane++) {
      const end = tactics.getRouteEndIndex(layout.routes, lane);
      let prev = -1;
      for (let i = 0; i <= end; i++) {
        const [x, z] = tactics.getRouteWaypoint(layout.routes, lane, i);
        const progress = tactics.getRouteProgress(layout.routes, lane, i, x, z);
        assert.ok(progress >= prev, `stage ${stage} lane ${lane} progress decreased at index ${i}`);
        assert.ok(progress >= 0 && progress <= 1);
        prev = progress;
      }
      const [endX, endZ] = tactics.getRouteWaypoint(layout.routes, lane, end);
      assert.equal(tactics.getRouteProgress(layout.routes, lane, end, endX, endZ), 1);
    }
  }
});

test('enemy composition balances stage 1 opening wave and introduces counters across stages and endless waves', () => {
  // Stage 1 Wave 1: raiders dominate (~64%), runners & shields are bounded (~18% each).
  assert.equal(tactics.getEnemyKindForWave(1, 1, 0.95), 'runner');
  assert.equal(tactics.getEnemyKindForWave(1, 1, 0.70), 'shield');
  assert.equal(tactics.getEnemyKindForWave(1, 1, 0.50), 'raider');

  // Stage 2 & 3 unlock tank, ram, assassin, and healer counters.
  assert.equal(tactics.getEnemyKindForWave(2, 1, 0.95), 'tank');
  assert.equal(tactics.getEnemyKindForWave(2, 2, 0.95), 'assassin');
  assert.equal(tactics.getEnemyKindForWave(2, 2, 0.72), 'ram');
  assert.equal(tactics.getEnemyKindForWave(3, 2, 0.95), 'healer');

  // Endless mode starting from Stage 1 must still unlock late-game enemy roles by Wave 5+.
  assert.equal(tactics.getEnemyKindForWave(1, 5, 0.96, true), 'healer');
  assert.equal(tactics.getEnemyKindForWave(1, 5, 0.85, true), 'assassin');
});

test('ranged tower kind classifier distinguishes ranged towers from utility pads', () => {
  for (const kind of ['tower', 'ballista', 'mage', 'cannon', 'frost', 'watch']) {
    assert.equal(tactics.isRangedTowerKind(kind), true);
  }
  for (const kind of ['barracks', 'wall', 'mill', 'empty']) {
    assert.equal(tactics.isRangedTowerKind(kind), false);
  }
});

test('wave tuning increases pressure without invalid values', () => {
  const early = tactics.getWaveTuning(1, 1, false);
  const late = tactics.getWaveTuning(10, 5, true);
  assert.ok(late.hpMultiplier > early.hpMultiplier);
  assert.ok(late.spawnInterval < early.spawnInterval);
  assert.ok(early.spawnInterval > 0 && Number.isFinite(early.spawnInterval));
  assert.ok(late.damageMultiplier > 0 && Number.isFinite(late.damageMultiplier));
});

test('every level hands the player the towers its enemies demand', () => {
  assert.equal(stageTowers.CF_STAGE_TOWERS.length, CF_STAGE_COUNT);
  stageTowers.CF_STAGE_TOWERS.forEach((loadout, idx) => {
    const stage = idx + 1;
    assert.ok(loadout.roster.length >= 1, `stage ${stage} has an empty roster`);
    assert.equal(new Set(loadout.roster).size, loadout.roster.length, `stage ${stage} repeats a tower`);
    for (const kind of loadout.roster) {
      assert.equal(tactics.isRangedTowerKind(kind), true, `stage ${stage} roster has a non-tower`);
    }
    if (loadout.airWaves) {
      assert.ok(
        loadout.roster.some((kind) => tactics.towerHitsAir(kind)),
        `stage ${stage} sends flyers but ships no anti-air tower`
      );
    }
    // Armoured tanks appear from stage 2 onward, so those levels must ship an anti-armour tower.
    if (stage >= 2) {
      assert.ok(
        loadout.roster.some((kind) => tactics.towerDamageMultiplier(kind, 'tank') > 1),
        `stage ${stage} sends tanks but ships no anti-armour tower`
      );
    }
  });
});

test('air and armour rules make the level roster matter', () => {
  assert.equal(tactics.towerHitsAir('cannon'), false);
  assert.equal(tactics.towerHitsAir('ballista'), false);
  assert.equal(tactics.towerHitsAir('watch'), true);
  assert.equal(tactics.towerHitsAir('tower'), true);
  assert.ok(tactics.towerDamageMultiplier('ballista', 'tank') > tactics.towerDamageMultiplier('tower', 'tank'));
  assert.ok(tactics.towerDamageMultiplier('cannon', 'ram') > tactics.towerDamageMultiplier('frost', 'ram'));
  assert.ok(tactics.towerDamageMultiplier('watch', 'flyer') > tactics.towerDamageMultiplier('mage', 'flyer'));
  assert.equal(tactics.isAirEnemy('flyer'), true);
  assert.equal(tactics.isArmoredEnemy('tank'), true);
});

test('air stages actually send flyers, ground stages never do', () => {
  assert.equal(tactics.getEnemyKindForWave(3, 2, 0.99, false, { air: true }), 'flyer');
  assert.notEqual(tactics.getEnemyKindForWave(3, 2, 0.99, false, { air: false }), 'flyer');
  // Flyers only join from stage 3 and from wave 2, so a stage 1 opening wave stays ground-only.
  assert.notEqual(tactics.getEnemyKindForWave(1, 1, 0.99, false, { air: true }), 'flyer');
  assert.notEqual(tactics.getEnemyKindForWave(3, 1, 0.99, false, { air: true }), 'flyer');
});

test('stage 1 is one road that really winds across the field', () => {
  const layout = maps.getCfMapLayout(1);
  assert.equal(layout.laneCount, 1);
  const xs = layout.routes[0].map(([x]) => x);
  let crossings = 0;
  for (let i = 1; i < xs.length; i++) if (Math.sign(xs[i]) !== Math.sign(xs[i - 1]) && xs[i] !== 0) crossings += 1;
  assert.ok(crossings >= 2, `road crosses the middle ${crossings} times`);
  assert.ok(Math.max(...xs.map(Math.abs)) >= 3.5, 'road swings wide');
  assert.ok(layout.pads.filter((p) => tactics.isRangedTowerKind(p.kind)).length >= 6, 'one road still gets plenty of tower pads');
});

test('field scenery never sits on a road, a pad or the keep', () => {
  for (let stage = 1; stage <= CF_STAGE_COUNT; stage++) {
    const layout = maps.getCfMapLayout(stage);
    // The middle of the board is kept clean on purpose; the sides still get a few pines and rocks.
    assert.ok(layout.props.length >= 2, `stage ${stage} has only ${layout.props.length} props`);
    for (const [, x, z] of layout.props) {
      for (const pad of layout.pads) assert.ok(Math.hypot(pad.x - x, pad.z - z) >= 2.0, `stage ${stage} prop on pad ${pad.id}`);
      assert.ok(Math.hypot(layout.keep.x - x, layout.keep.z - z) >= layout.plazaRadius + 1.6, `stage ${stage} prop in the courtyard`);
      layout.lanes.forEach((lane, li) => {
        for (let i = 0; i < lane.route.length - 1; i++) {
          const [ax, az] = lane.route[i];
          const [bx, bz] = lane.route[i + 1];
          const dx = bx - ax, dz = bz - az;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
          assert.ok(Math.hypot(x - (ax + dx * t), z - (az + dz * t)) >= lane.width / 2 + 0.85, `stage ${stage} prop on lane ${li}`);
        }
      });
    }
  }
});
