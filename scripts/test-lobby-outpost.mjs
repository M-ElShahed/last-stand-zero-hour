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
