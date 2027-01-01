import test from 'node:test';
import assert from 'node:assert/strict';
import { readSource } from './lib-repo-source.mjs';

const { lobbyFrameNdc, LOBBY_CAMERA } = await import('../src/game/lobbyFrame.ts');
const engine = await readSource('src/game/GameEngine.ts');
const street = await readSource('src/game/engine/LobbyStreet.ts');

const props = [...street.matchAll(/\{ id: '(\w+)', x: ([-\d.]+), z: ([-\d.]+)/g)].map(([, id, x, z]) => ({ id, x: +x, z: +z }));

test('the lobby is a real stage: the picked city, its road and its light', () => {
  assert.match(street, /assembleRoadInto\(street, \{ actId: 1, cityId: city \}\)/, 'the lobby must build the combat street, not a copy of it');
  assert.match(engine, /public setLobbyStage\(stage: number\)/);
});

test('a street is built once per city, and its memory is given back when a run starts', () => {
  assert.match(street, /if \(this\.city !== city\) \{/, 'changing hero must not rebuild the street');
  const run = engine.slice(engine.indexOf('public startRun('), engine.indexOf('public startRun(') + 2500);
  assert.match(run, /this\.lobbyStreet\.clear\(\)/, 'two streets would stand in memory during a run');
});

test('every prop shows at least part of itself on a phone, and none stands in front of the hero', () => {
  assert.equal(props.length, 4);
  for (const aspect of [360 / 800, 390 / 844]) {
    for (const p of props) {
      // Half a metre is the near edge of the smallest of them.
      const inner = lobbyFrameNdc(p.x - Math.sign(p.x) * 0.5, 0.5, p.z, aspect).x;
      assert.ok(Math.abs(inner) < 1, `${p.id} at ${p.x} is off the side of the screen`);
      assert.ok(p.z < -2, `${p.id} is beside the hero, not behind`);
    }
  }
});

test('the engine frames the lobby with the pose this test projects with', () => {
  assert.match(engine, /this\.camera\.position\.set\(0, LOBBY_CAMERA\.height, LOBBY_CAMERA\.distance\)/);
  assert.match(engine, /this\.camera\.lookAt\(0, LOBBY_CAMERA\.lookAtY, 0\)/);
  assert.ok(LOBBY_CAMERA.distance > 0 && LOBBY_CAMERA.height > 0);
});
