import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { OUTPOST_ANCHORS, lobbyFrameNdc, LOBBY_CAMERA } = await import('../src/game/lobbyFrame.ts');
const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

test('the lobby outpost frame budget stays inside the portrait frame', () => {
  // 360x844 and 390x844 are the phones the review renders on. A prop outside this frame is a prop
  // nobody sees: the withdrawn attempt put the radar at x=-3.6 and nothing but wall showed.
  for (const [w, h] of [[360, 844], [390, 844]]) {
    const aspect = w / h;
    for (const [name, p] of Object.entries(OUTPOST_ANCHORS)) {
      const ndc = lobbyFrameNdc(p.x, p.y, p.z, aspect);
      assert.ok(Math.abs(ndc.x) <= 0.92, `${name} sits at ndc.x ${ndc.x.toFixed(2)} on ${w}x${h}, off the side`);
      assert.ok(Math.abs(ndc.y) <= 0.95, `${name} sits at ndc.y ${ndc.y.toFixed(2)} on ${w}x${h}, off the top or bottom`);
    }
  }
});

test('every anchor is behind the framing pillars', () => {
  for (const [name, p] of Object.entries(OUTPOST_ANCHORS)) {
    assert.ok(p.z < -3.6, `${name} is at z ${p.z}, in front of the pillars at -3.5`);
  }
});

test('the engine frames the lobby with the pose the test projects with', () => {
  assert.match(engine, /this\.camera\.position\.set\(0, LOBBY_CAMERA\.height, LOBBY_CAMERA\.distance\)/);
  assert.match(engine, /this\.camera\.lookAt\(0, LOBBY_CAMERA\.lookAtY, 0\)/);
  assert.doesNotMatch(engine, /this\.camera\.position\.set\(0, 1\.54, 5\.75\)/, 'no second copy of the lobby pose');
  assert.ok(LOBBY_CAMERA.distance > 0 && LOBBY_CAMERA.height > 0);
});

test('the lobby sky is still the scene background', () => {
  assert.match(engine, /this\.scene\.background = new THREE\.Color\(0x0ea5e9\)/);
});
