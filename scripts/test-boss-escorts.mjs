import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const { advanceEscortStation, isEscortStationActive, ESCORT_LEAD_Z, ESCORT_HANDOFF_DIST_Z } =
  await import('../src/game/engine/bossEscort.ts');

const PLAYER_Z = 5.2;
const BOSS_SPEED = 1.75;
const RUNNER_SPEED = 1.2;
const BOSS_RADIUS = 1.05;
const RUNNER_RADIUS = 0.6;
const DT = 1 / 60;

/**
 * The bug this replaces: an Endless main boss spawns at z -42 and its runners at z -36, and the boss
 * closes at 1.75 against the runner's 1.2, so it caught them in six or seven seconds and walked
 * through them. On screen they stood between its legs. The runners also steered toward the player's
 * lane the whole way, so the lanes they spawned in collapsed into one.
 *
 * The assertions are about behaviour over time, not a spawn coordinate: the escort must still hold
 * its lead and its lane at two, five and eight seconds.
 */
const simulate = ({ stationKeeping, seconds = 10, lanes = [-2, 0] }) => {
  const boss = { z: -42, x: 0 };
  const escorts = lanes.map((lane) => ({ lane, z: -36, x: lane }));
  const samples = [];
  const steps = Math.round(seconds / DT);
  for (let step = 1; step <= steps; step += 1) {
    boss.z += BOSS_SPEED * DT;
    for (const escort of escorts) {
      if (stationKeeping && isEscortStationActive(PLAYER_Z - boss.z)) {
        const next = advanceEscortStation({
          escortZ: escort.z,
          escortX: escort.x,
          bossZ: boss.z,
          bossSpeed: BOSS_SPEED,
          ownSpeed: RUNNER_SPEED,
          laneX: escort.lane,
          dt: DT,
        });
        escort.z = next.z;
        escort.x = next.x;
      } else {
        // The old behaviour: the escort walks at its own speed and drifts toward the player lane.
        escort.z += RUNNER_SPEED * DT;
        const dir = Math.max(-1, Math.min(1, 0 - escort.x));
        escort.x += dir * 1.15 * DT;
      }
    }
    const at = step * DT;
    if ([2, 5, 8].some((mark) => Math.abs(at - mark) < DT / 2)) {
      samples.push({
        at: Math.round(at),
        bossZ: boss.z,
        escorts: escorts.map((e) => ({ z: e.z, x: e.x, lane: e.lane })),
      });
    }
  }
  return samples;
};

test('an escort never lets the boss overtake it, at two, five and eight seconds', () => {
  for (const sample of simulate({ stationKeeping: true })) {
    for (const escort of sample.escorts) {
      const gap = escort.z - sample.bossZ;
      assert.ok(
        gap >= ESCORT_LEAD_Z - 0.05,
        `at ${sample.at}s an escort was ${gap.toFixed(2)} ahead of the boss, under the ${ESCORT_LEAD_Z} lead`
      );
      const distance = Math.hypot(escort.z - sample.bossZ, escort.x - 0);
      assert.ok(
        distance > BOSS_RADIUS + RUNNER_RADIUS,
        `at ${sample.at}s an escort was ${distance.toFixed(2)} from the boss, inside its body`
      );
    }
  }
});

test('escorts hold their own lanes instead of collapsing onto the player lane', () => {
  for (const sample of simulate({ stationKeeping: true })) {
    const [first, second] = sample.escorts;
    assert.ok(
      Math.abs(first.x - second.x) >= 1.9,
      `at ${sample.at}s the escorts were ${Math.abs(first.x - second.x).toFixed(2)} apart, which is one lane not two`
    );
    for (const escort of sample.escorts) {
      assert.ok(
        Math.abs(escort.x - escort.lane) < 0.05,
        `at ${sample.at}s an escort drifted from lane ${escort.lane} to ${escort.x.toFixed(2)}`
      );
    }
  }
});

test('the old behaviour fails the same checks, so the test can see the bug', () => {
  const samples = simulate({ stationKeeping: false });
  const caught = samples.some((sample) =>
    sample.escorts.some((escort) => escort.z - sample.bossZ < ESCORT_LEAD_Z)
  );
  assert.equal(caught, true, 'without station keeping the boss must still overtake its escort');
  const stacked = samples.some((sample) => {
    const [first, second] = sample.escorts;
    return Math.abs(first.x - second.x) < 1.9;
  });
  assert.equal(stacked, true, 'and the lanes must still collapse toward the player lane');
});

test('station keeping ends when the boss reaches its standoff, so the escort can fight', () => {
  assert.equal(isEscortStationActive(40), true, 'a boss far back keeps its escort on station');
  assert.equal(isEscortStationActive(ESCORT_HANDOFF_DIST_Z + 0.1), true);
  assert.equal(isEscortStationActive(ESCORT_HANDOFF_DIST_Z), false, 'at the standoff the escort is released');
  assert.equal(isEscortStationActive(Number.NaN), false, 'a missing boss is not a station');
});

test('the engine wires escorts to their boss and lane, and station-keeps them', async () => {
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  assert.match(engine, /unit\.escortOf = boss\.id;/, 'an escort must know which boss it walks with');
  assert.match(engine, /unit\.escortLane = lx;/, 'and which lane it holds');
  assert.match(
    engine,
    /advanceEscortStation\(\{/,
    'the engine must move an escort through the tested station-keeping function'
  );
  assert.match(engine, /isEscortStationActive\(bossDistZ\)/, 'and only while the boss is still closing');
});
