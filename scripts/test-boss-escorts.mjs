import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const {
  advanceEscortStation,
  isEscortStationActive,
  bossClosingSpeed,
  BOSS_STANDOFF_DIST_Z,
  BOSS_CLEAR_ROAD_SEC,
  BOSS_WALK_IN_SPEED,
  ESCORT_HANDOFF_DIST_Z,
  ESCORT_LEAD_Z,
} = await import('../src/game/engine/bossEscort.ts');

/**
 * The bug this replaces, twice over.
 *
 * First: an Endless main boss spawns at z -42 and its runners at z -36; the boss closes faster than
 * they walk, caught them in six or seven seconds and walked through them, so on screen they stood
 * between its legs. Second, and the reason this file was rewritten: the first version of this test
 * simulated 1.75 against 1.2 - the bodies' own walk speeds - while the engine moved a distant boss
 * faster. It was green about a fight that does not happen. The speed below comes from the function
 * the engine uses.
 */
const PLAYER_Z = 5.2;
const BOSS_RADIUS = 1.05;
const RUNNER_RADIUS = 0.6;
const DT = 1 / 60;
/** The boss's base walk speed at the point it spawns, before the engine's own scaling. */
const BOSS_BASE_SPEEDS = [1.75, 3.0, 5.95];
const RUNNER_SPEEDS = [1.2, 5.4];
/**
 * One frame of the fastest closing speed. The boss moves before the escort is stepped, so on the
 * frame the escort is released it can be one boss-step short of the lead - and no more than that.
 */
const ONE_FRAME_OF_CLOSING = bossClosingSpeed(Math.max(...BOSS_BASE_SPEEDS)) / 60;

const simulate = ({ seconds = 10, bossBaseSpeed, runnerSpeed, lanes = [-2, 0] }) => {
  const boss = { z: -42 };
  const escorts = lanes.map((lane) => ({ lane, z: -36, x: lane }));
  const frames = [];
  const steps = Math.round(seconds / DT);
  for (let step = 1; step <= steps; step += 1) {
    const bossDistZ = PLAYER_Z - boss.z;
    const closing = bossClosingSpeed(bossBaseSpeed);
    if (bossDistZ > BOSS_STANDOFF_DIST_Z) {
      boss.z += closing * DT;
    }
    for (const escort of escorts) {
      if (isEscortStationActive(PLAYER_Z - boss.z)) {
        const next = advanceEscortStation({
          escortZ: escort.z,
          escortX: escort.x,
          bossZ: boss.z,
          bossSpeed: closing,
          ownSpeed: runnerSpeed,
          laneX: escort.lane,
          dt: DT,
        });
        escort.z = next.z;
        escort.x = next.x;
      } else {
        escort.z += runnerSpeed * DT;
      }
    }
    frames.push({
      at: +(step * DT).toFixed(3),
      bossZ: boss.z,
      escorts: escorts.map((e) => ({ z: e.z, x: e.x, lane: e.lane })),
    });
  }
  return frames;
};

const at = (frames, mark) => frames.find((f) => Math.abs(f.at - mark) < DT / 2);

test('an escort never lets the boss overtake it, for every real boss speed', () => {
  for (const bossBaseSpeed of BOSS_BASE_SPEEDS) {
    for (const runnerSpeed of RUNNER_SPEEDS) {
      const frames = simulate({ bossBaseSpeed, runnerSpeed });
      for (const mark of [2, 5, 8]) {
        const sample = at(frames, mark);
        for (const escort of sample.escorts) {
          const gap = escort.z - sample.bossZ;
          assert.ok(
            gap >= ESCORT_LEAD_Z - ONE_FRAME_OF_CLOSING,
            `boss ${bossBaseSpeed} vs runner ${runnerSpeed} at ${mark}s: escort ${gap.toFixed(2)} ahead, under the ${ESCORT_LEAD_Z} lead`
          );
          const distance = Math.hypot(escort.z - sample.bossZ, escort.x);
          assert.ok(
            distance > BOSS_RADIUS + RUNNER_RADIUS,
            `boss ${bossBaseSpeed} vs runner ${runnerSpeed} at ${mark}s: escort ${distance.toFixed(2)} from the boss, inside its body`
          );
        }
      }
    }
  }
});

test('escorts hold their own lanes instead of collapsing onto the player lane', () => {
  for (const bossBaseSpeed of BOSS_BASE_SPEEDS) {
    const frames = simulate({ bossBaseSpeed, runnerSpeed: RUNNER_SPEEDS[0] });
    for (const mark of [2, 5, 8]) {
      const sample = at(frames, mark);
      const [first, second] = sample.escorts;
      assert.ok(
        Math.abs(first.x - second.x) >= 1.9,
        `at ${mark}s the escorts were ${Math.abs(first.x - second.x).toFixed(2)} apart, which is one lane not two`
      );
      for (const escort of sample.escorts) {
        assert.ok(
          Math.abs(escort.x - escort.lane) < 0.05,
          `at ${mark}s an escort drifted from lane ${escort.lane} to ${escort.x.toFixed(2)}`
        );
      }
    }
  }
});

test('the boss walks on: long enough to be seen, and never a run', () => {
  // The owner, 1 January: it should not just run in. It crossed the road in a second and a half.
  const walkInSec = (fromZ, speed) => (PLAYER_Z - fromZ - BOSS_STANDOFF_DIST_Z) / bossClosingSpeed(speed);
  // The engine's own speeds: the road's 4.2 plus 1.75, times the stage scale.
  for (const scale of [1, 1.15, 1.3]) {
    const speed = (4.2 + 1.75) * scale;
    const campaign = walkInSec(-30, speed);
    const endless = walkInSec(-42, speed);
    assert.ok(campaign >= 4 && campaign <= 5, `campaign walk-in at x${scale} took ${campaign.toFixed(1)}s`);
    assert.ok(endless >= 6 && endless <= 7, `endless walk-in at x${scale} took ${endless.toFixed(1)}s`);
  }
  assert.equal(bossClosingSpeed(50), BOSS_WALK_IN_SPEED, 'an enraged boss does not run either');
  assert.equal(
    ESCORT_HANDOFF_DIST_Z,
    BOSS_STANDOFF_DIST_Z,
    'an escort is released when the boss stops walking, not before'
  );
});

test('no gate sign walks on in front of the boss', async () => {
  // The last gate allowed leaves z -41 this long before the boss does, and moves with the road.
  const ROAD_SPEED = 4.2;
  for (const bossFromZ of [-30, -42]) {
    const arrives = (PLAYER_Z - bossFromZ - BOSS_STANDOFF_DIST_Z) / BOSS_WALK_IN_SPEED;
    const gateZ = -41 + ROAD_SPEED * (BOSS_CLEAR_ROAD_SEC + arrives);
    assert.ok(gateZ > PLAYER_Z, `the last gate must be behind the squad when the boss arrives, it is at ${gateZ.toFixed(1)}`);
  }
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  assert.match(engine, /chosen === 'gate' && this\.bossDueWithin\(BOSS_CLEAR_ROAD_SEC\) \? 'crate' : chosen/);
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
  assert.match(
    engine,
    /bossSpeed: bossClosingSpeed\(boss\.speed\)/,
    'the escort must be handed the speed the boss is actually closing at, not its walk speed'
  );
  assert.match(
    engine,
    /z\.rig\.root\.position\.z \+= bossClosingSpeed\(z\.speed\) \* moveDt;/,
    'and the boss must move by the same function, so the two speeds cannot drift apart'
  );
  assert.doesNotMatch(engine, /distZ > 13\.5 \? 2\.4 : 1\.0/, 'the approach multiplier must not be written inline');
});
