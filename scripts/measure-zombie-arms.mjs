/**
 * Measures the zombie bodies' upper-arm elevation on their own borrowed locomotion, without a
 * browser: load the GLBs, run the same `retargetRotationClip` the game runs, freeze the mixer and
 * step to 0 / 25 / 50 / 75% of the clip, and report the angle of each upper arm from straight down
 * (0 = hanging, 90 = horizontal, 180 = straight up).
 *
 * This is how the shielder's "arms never come below horizontal" was diagnosed. The render showed
 * it; this says which term was wrong. Run it after changing `retarget.ts` or swapping a body:
 *
 *   node scripts/measure-zombie-arms.mjs
 *
 * It reads the raw GLBs, so it needs the models to be meshopt-decompressed first:
 *   gltf-transform copy public/models/hero_tarek.glb /tmp/plain/hero.glb
 *   gltf-transform copy public/models/zombie_fuz.glb  /tmp/plain/zombie_fuz.glb
 * The game's loader decompresses them itself; this script does not, to keep three's meshopt decoder
 * out of a diagnostic.
 */
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { retargetRotationClip } from '../src/game/retarget.ts';

const MODEL_DIR = process.env.PLAIN_MODELS || '/tmp/plain';
const HERO = `${MODEL_DIR}/hero.glb`;

// GLTFLoader wants a browser for textures. The skeletons and clips do not need one.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
globalThis.Image = class {
  constructor() { this.width = 1; this.height = 1; }
  set src(_v) { setTimeout(() => this.onload && this.onload(), 0); }
  addEventListener() {}
  removeEventListener() {}
};
globalThis.URL.createObjectURL ??= () => 'blob:stub';
const fakeElement = () => ({ style: {}, setAttribute() {}, getContext: () => null });
globalThis.document ??= { createElementNS: fakeElement, createElement: fakeElement };

const load = (path) =>
  new Promise((resolve, reject) => {
    const data = fs.readFileSync(path);
    const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    new GLTFLoader().parse(buffer, '', resolve, reject);
  });

const angleFromDown = (dir) => THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, -dir.y))));

/** Freeze the clip at a phase and read both upper arms out of world space. */
const armAngles = (scene, clip) => {
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(clip).play();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const rows = [];
  for (const phase of [0, 0.25, 0.5, 0.75]) {
    mixer.setTime(phase * clip.duration);
    scene.updateMatrixWorld(true);
    const row = { phase };
    for (const side of ['Left', 'Right']) {
      // GLTFLoader sanitises `mixamorig:LeftArm` to `mixamorigLeftArm`.
      const arm = scene.getObjectByName(`mixamorig${side}Arm`);
      const fore = scene.getObjectByName(`mixamorig${side}ForeArm`);
      if (!arm || !fore) continue;
      arm.getWorldPosition(a);
      fore.getWorldPosition(b);
      row[side] = +angleFromDown(b.sub(a).normalize()).toFixed(1);
    }
    rows.push(row);
  }
  mixer.stopAllAction();
  return rows;
};

const rotationOnly = (clip) =>
  new THREE.AnimationClip(clip.name, clip.duration, clip.tracks.filter((t) => t.name.endsWith('.quaternion')));

const hero = await load(HERO);
const bodies = (process.argv.slice(2).length ? process.argv.slice(2) : ['zombie_fuz', 'zombie_girl', 'zombie_parasite']);

console.log('source hero clip elevation (0 = hanging, 90 = horizontal, 180 = up):');
for (const name of ['idle', 'walk', 'run']) {
  const clip = hero.animations.find((c) => c.name === name);
  if (!clip) continue;
  console.log(`  ${name.padEnd(5)}`, armAngles(hero.scene, clip).map((r) => `${r.phase * 100}% L${r.Left}/R${r.Right}`).join('  '));
}

for (const body of bodies) {
  const gltf = await load(`${MODEL_DIR}/${body}.glb`);
  const wantsRun = !body.includes('fuz'); // shielder plays walk, runner/charger play run
  const clipName = wantsRun ? 'run' : 'walk';
  const source = hero.animations.find((c) => c.name === clipName);
  if (!source) continue;
  const retargeted = retargetRotationClip(hero.scene, gltf.scene, rotationOnly(source));
  console.log(`\n${body} on retargeted ${clipName}:`, armAngles(gltf.scene, retargeted).map((r) => `${r.phase * 100}% L${r.Left}/R${r.Right}`).join('  '));
}
