import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const env = await readFile(new URL('../src/game/environment.ts', import.meta.url), 'utf8');
const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

const backdropBody = () => {
  const start = env.indexOf('export function createLobbyStageBackdrop');
  assert.ok(start > -1, 'the backdrop builder must exist');
  const next = env.indexOf('\nexport ', start + 1);
  return env.slice(start, next === -1 ? env.length : next);
};

test('the lobby backdrop is geometry, not a painted panel', () => {
  assert.doesNotMatch(
    backdropBody(),
    /CanvasTexture|document\.createElement\('canvas'\)/,
    'a 2D canvas panel cannot take a shadow or hold depth'
  );
  assert.doesNotMatch(env, /backdropMesh/, 'the painted sky plane must be gone, not merely unused');
  assert.match(env, /export function buildTacticalOutpost/, 'the outpost builder must exist');
  assert.match(backdropBody(), /buildTacticalOutpost\(\)/, 'the backdrop must stand on the outpost');
});

test('the outpost is lit and shadowed like the rest of the scene', () => {
  const outpost = env.slice(env.indexOf('export function buildTacticalOutpost'));
  const body = outpost.slice(0, outpost.indexOf('\n}\n'));
  assert.match(body, /MeshStandardMaterial/, 'outpost surfaces must take the daylight rig');
  assert.doesNotMatch(body, /MeshBasicMaterial/, 'an unlit material cannot show light or shadow');
  assert.match(body, /castShadow = true/, 'the masts and poles must cast');
  assert.match(body, /receiveShadow = true/, 'the apron must receive the hero shadow');
});

test('the sky behind the outpost is the scene background', () => {
  assert.match(engine, /this\.scene\.background = new THREE\.Color\(0x0ea5e9\)/, 'lobby sky comes from the background');
});

const { OUTPOST_ANCHORS, lobbyFrameNdc, LOBBY_CAMERA } = await import('../src/game/lobbyFrame.ts');

test('every outpost anchor is inside the portrait frame it ships on', () => {
  // 360x844 and 390x844 are the two phones the reviewer measures on; portrait is the narrow case,
  // and a prop outside this frame is a prop nobody sees.
  for (const [w, h] of [[360, 844], [390, 844]]) {
    const aspect = w / h;
    for (const [name, p] of Object.entries(OUTPOST_ANCHORS)) {
      const ndc = lobbyFrameNdc(p.x, p.y, p.z, aspect);
      assert.ok(Math.abs(ndc.x) <= 0.92, `${name} sits at ndc.x ${ndc.x.toFixed(2)} on ${w}x${h}, off the side`);
      assert.ok(Math.abs(ndc.y) <= 0.95, `${name} sits at ndc.y ${ndc.y.toFixed(2)} on ${w}x${h}, off the top or bottom`);
    }
  }
});

test('the outpost sits behind the hero, not around him', () => {
  for (const [name, p] of Object.entries(OUTPOST_ANCHORS)) {
    assert.ok(p.z < -3.6, `${name} is at z ${p.z}, in front of the framing pillars`);
  }
  assert.ok(LOBBY_CAMERA.distance > 0 && LOBBY_CAMERA.height > 0, 'the lobby pose must be the one the test projects with');
});
