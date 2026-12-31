import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadModule(path, replacements = []) {
  let src = await readFile(new URL(path, import.meta.url), 'utf8');
  for (const [from, to] of replacements) src = src.split(from).join(to);
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

// disposal.ts imports three for its types only; the module body runs with none of it.
const disposal = await loadModule('../src/game/engine/disposal.ts', [["import * as THREE from 'three';", 'const THREE = {};']]);
const engineSrc = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

function fakeRig() {
  const calls = { skeleton: 0, geometry: [], material: [], texture: [] };
  const texture = { isTexture: true, dispose: () => calls.texture.push('tex') };
  const sharedGeometry = { name: 'template' };
  const ownGeometry = { name: 'own', dispose() { calls.geometry.push('own'); } };
  const sharedMaterial = { name: 'templateMat' };
  const ownMaterial = { name: 'ownMat', map: texture, dispose() { calls.material.push('ownMat'); } };
  const skeleton = { dispose: () => { calls.skeleton += 1; } };
  const body = {
    isMesh: true,
    isSkinnedMesh: true,
    geometry: ownGeometry,
    material: [ownMaterial],
    skeleton,
  };
  const templatePart = { isMesh: true, geometry: sharedGeometry, material: sharedMaterial };
  const root = { traverse: (cb) => [body, templatePart].forEach(cb) };
  return { root, calls, sharedGeometry, sharedMaterial, ownGeometry, ownMaterial, skeleton };
}

test('a replaced lobby rig releases its skeleton, which owns the bone texture', () => {
  const rig = fakeRig();
  disposal.disposeHumanoidRig(rig.root, new Set([rig.sharedGeometry]), new Set([rig.sharedMaterial]));
  assert.equal(rig.calls.skeleton, 1, 'skeleton.dispose() is what frees the bone texture the skinned mesh allocates on its first draw');
});

test('the rig frees what it owns and keeps the cached template alive', () => {
  const rig = fakeRig();
  disposal.disposeHumanoidRig(rig.root, new Set([rig.sharedGeometry]), new Set([rig.sharedMaterial]));
  assert.deepEqual(rig.calls.geometry, ['own'], 'the rig own geometry is released');
  assert.deepEqual(rig.calls.material, ['ownMat'], 'the rig own material is released');
});

test('no texture is disposed from a rig, because every rig texture is shared', () => {
  const rig = fakeRig();
  disposal.disposeHumanoidRig(rig.root, new Set([rig.sharedGeometry]), new Set([rig.sharedMaterial]));
  assert.deepEqual(rig.calls.texture, [], 'disposing a shared texture does not free it, it makes the next rig re-upload the same image');
});

test('the swap site releases the rig it replaces instead of only detaching it', () => {
  const swap = engineSrc.slice(engineSrc.indexOf('this.lobbyGroup.remove(this.lobbyHeroRig.root)'));
  const block = swap.slice(0, 220);
  assert.ok(block.includes('this.disposeLobbyRig(this.lobbyHeroRig.root)'), 'detaching the old rig without releasing it leaks one rig per rebuild');
  assert.ok(
    swap.indexOf('this.disposeLobbyRig(this.lobbyHeroRig.root)') < swap.indexOf('createHeroRig(hero, weapon'),
    'the old rig has to be released before the replacement is built'
  );
});

test('the run boundary releases the combat hero rig too', () => {
  const start = engineSrc.indexOf('private clearCombatWorld');
  const release = engineSrc.indexOf('this.disposeLobbyRig(this.heroRig.root)', start);
  const drop = engineSrc.indexOf('this.heroRig = null', start);
  assert.ok(release !== -1, 'the combat hero rig was dropped at the run boundary the same way, one rig per run');
  assert.ok(release < drop, 'release it before the reference goes');
});
