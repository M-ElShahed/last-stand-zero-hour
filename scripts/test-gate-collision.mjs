import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/game/gateCollision.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

// The engine's numbers, so the sweep runs at the speeds and the geometry the game actually uses.
const PLAYER_Z = 5.2;
const ROAD_SPEED = 4.2;
const GATE_WIDTH = 3.25;
const GATE_X = 1.75;
const LANE_HALF_WIDTH = 3.45;
const DT = 1 / 60;

function makePair(pairId, z, leftFirst = true) {
  const left = { id: pairId * 10 + 1, pairId, x: -GATE_X, z, width: GATE_WIDTH, triggered: false };
  const right = { id: pairId * 10 + 2, pairId, x: GATE_X, z, width: GATE_WIDTH, triggered: false };
  return leftFirst ? [left, right] : [right, left];
}

/**
 * One frame of GameEngine.updateCombat after the gates have moved: resolve gates closest to the
 * player first and lock each taken gate's pair sibling, exactly as the engine loop does. Returns the
 * ids collected this frame.
 */
function resolveFrame(gates, playerX) {
  const ids = [];
  let gate;
  while ((gate = mod.pickTriggeredGate(gates, playerX, PLAYER_Z)) !== null) {
    gate.triggered = true;
    ids.push(gate.id);
    if (gate.pairId !== undefined) {
      for (const sibling of gates) {
        if (sibling !== gate && sibling.pairId === gate.pairId && !sibling.triggered) {
          sibling.triggered = true;
        }
      }
    }
  }
  return ids;
}

/**
 * A whole pass: the pair arrives at the player plane while the player strafes across the lane.
 * `arrivePhase` is where in the strafe the pair enters the capture window - 0.5 means the player is
 * crossing the centre line at the moment the pair arrives, which is the case the player reported.
 */
function simulate({ from, to, speed, leftFirst = true, arrivePhase = 0.5, maxFrames = 900 }) {
  const travelFrames = speed > 0 ? Math.ceil(Math.abs(to - from) / (speed * DT)) : 0;
  const framesToArrival = Math.round(travelFrames * arrivePhase);
  const gates = makePair(1, PLAYER_Z - 0.85 - ROAD_SPEED * DT * framesToArrival, leftFirst);
  const collected = [];
  const perFrame = [];

  for (let frame = 0; frame < maxFrames; frame++) {
    const progress = travelFrames > 0 ? Math.min(1, frame / travelFrames) : 1;
    const playerX = from + (to - from) * progress;
    for (const gate of gates) gate.z += ROAD_SPEED * DT;
    const ids = resolveFrame(gates, playerX);
    perFrame.push(ids.length);
    for (const id of ids) collected.push({ id, playerX, x: gates.find((g) => g.id === id).x, frame });
    if (gates.every((g) => g.z > PLAYER_Z + 5)) break;
  }

  return { collected, perFrame, gates, framesToArrival };
}

function assertOnePerPair(result, label) {
  const maxPerFrame = Math.max(0, ...result.perFrame);
  assert.ok(maxPerFrame <= 1, `${label}: ${maxPerFrame} gates collected in one frame`);
  assert.equal(result.collected.length, 1, `${label}: took ${result.collected.length} gates, expected 1`);
}

test('the centre line takes a gate instead of slipping between the pair', () => {
  for (const x of [0, 0.01, -0.01, 0.05, -0.05]) {
    const ids = resolveFrame(makePair(1, PLAYER_Z), x);
    assert.equal(ids.length, 1, `x=${x} collected ${ids.length} gates`);
  }
});

test('every x in the lane takes exactly one gate, and the one on that side of the centre', () => {
  for (let x = -LANE_HALF_WIDTH; x <= LANE_HALF_WIDTH + 1e-9; x += 0.05) {
    const gates = makePair(1, PLAYER_Z);
    const ids = resolveFrame(gates, x);
    assert.equal(ids.length, 1, `x=${x.toFixed(2)} collected ${ids.length} gates`);
    if (Math.abs(x) >= 0.05) {
      const taken = gates.find((g) => g.id === ids[0]);
      assert.equal(Math.sign(taken.x), Math.sign(x), `x=${x.toFixed(2)} took the gate on the other side`);
    }
  }
});

test('a full lane sweep at every strafe speed takes one gate per pair, never two', () => {
  for (const speed of [0.5, 2, 6, 14, 30, 60, 120, 200]) {
    for (const [from, to] of [
      [-LANE_HALF_WIDTH, LANE_HALF_WIDTH],
      [LANE_HALF_WIDTH, -LANE_HALF_WIDTH],
      [-LANE_HALF_WIDTH, 0],
      [0, LANE_HALF_WIDTH],
    ]) {
      for (const leftFirst of [true, false]) {
        for (const arrivePhase of [0, 0.25, 0.5, 0.75, 1]) {
          const label = `strafe ${from} -> ${to} at ${speed} u/s, pair arriving at phase ${arrivePhase} (${leftFirst ? 'left' : 'right'} gate first in the array)`;
          assertOnePerPair(simulate({ from, to, speed, leftFirst, arrivePhase }), label);
        }
      }
    }
  }
});

test('a fast strafe through the exact centre never collects both gates of the pair', () => {
  for (const speed of [20, 40, 60, 90, 120, 200]) {
    for (const leftFirst of [true, false]) {
      const result = simulate({ from: -LANE_HALF_WIDTH, to: LANE_HALF_WIDTH, speed, leftFirst, arrivePhase: 0.5 });
      assertOnePerPair(result, `centre strafe at ${speed} u/s`);
    }
  }
});

test('the gate taken is the one the player was on when the pair arrived, not the one he drifted to', () => {
  // Starts on the left and crosses at speed, but the pair is already at the plane on frame one: the
  // left gate is the one he walked into, and the right one is not his to take afterwards.
  const result = simulate({ from: -2.5, to: 3.4, speed: 120, arrivePhase: 0 });
  assertOnePerPair(result, 'left-then-right strafe');
  assert.equal(Math.sign(result.collected[0].x), -1);
});

test('standing still off centre takes the gate on that side at every offset', () => {
  for (const x of [-3.4, -2.2, -1.75, -1, -0.3, 0.3, 1, 1.75, 2.2, 3.4]) {
    const result = simulate({ from: x, to: x, speed: 0 });
    assertOnePerPair(result, `parked at x=${x}`);
    assert.equal(Math.sign(result.collected[0].x), Math.sign(x), `parked at x=${x}`);
  }
});

test('gates that are not at the player plane are not collected', () => {
  assert.deepEqual(resolveFrame(makePair(1, PLAYER_Z - 2), 0), []);
  assert.deepEqual(resolveFrame(makePair(1, PLAYER_Z + 2), 0), []);
  assert.equal(resolveFrame(makePair(1, PLAYER_Z + 0.4), 0).length, 1);
});
