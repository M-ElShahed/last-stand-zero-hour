/**
 * Wave 0A gate: how many soldiers can march before a phone drops frames.
 * Open /bench/crownfall-horde.html?n=150 on the dev server (or a phone on the same
 * network). After a 2 s warm-up it measures 10 s and prints p50 / p10 FPS, the draw
 * calls and triangles, and leaves them on window.__hordeBench for scripts.
 * Dev-only: vite build does not include bench/.
 */

import * as THREE from 'three';
import { HordeRenderer, parseCrowd } from '../horde';

const params = new URLSearchParams(location.search);
const N = Math.max(1, Number(params.get('n')) || 150);
const WARMUP_MS = 2000;
const MEASURE_MS = 10000;

const narrow = Math.min(innerWidth, innerHeight) < 600 || (navigator.hardwareConcurrency || 8) <= 4;
const renderer = new THREE.WebGLRenderer({ antialias: !narrow, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, narrow ? 1.5 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3ff);
const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.5, 200);
camera.position.set(0, 38, 24);
camera.lookAt(0, 0, -4);

scene.add(new THREE.HemisphereLight(0xffffff, 0x5a8f3a, 1.6));
const sun = new THREE.DirectionalLight(0xfff2d6, 2.2);
sun.position.set(12, 24, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(narrow ? 1024 : 2048, narrow ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, far: 80 });
scene.add(sun);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshLambertMaterial({ color: 0x6cc24a }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// A winding dirt road from the far edge to the keep, like the reference picture.
const road = new THREE.CatmullRomCurve3(
  [[-7, -34], [-8, -24], [2, -20], [8, -14], [4, -6], [-6, -2], [-8, 6], [0, 10], [0, 16]].map(
    ([x, z]) => new THREE.Vector3(x, 0, z)
  )
);
const roadLength = road.getLength();
const LUT = 1024;
const lutPos = road.getSpacedPoints(LUT);
const lutFacing = lutPos.map((_, i) => {
  const a = lutPos[Math.max(0, i - 1)];
  const b = lutPos[Math.min(LUT, i + 1)];
  return Math.atan2(b.x - a.x, b.z - a.z);
});
const roadMesh = new THREE.Mesh(
  new THREE.TubeGeometry(road, 200, 2.2, 4, false),
  new THREE.MeshLambertMaterial({ color: 0xd9b77a })
);
roadMesh.scale.y = 0.02;
roadMesh.position.y = 0.03;
roadMesh.receiveShadow = true;
scene.add(roadMesh);

const keep = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshLambertMaterial({ color: 0x3b6fd8 }));
keep.position.set(0, 2, 19);
keep.castShadow = true;
scene.add(keep);

const horde = new HordeRenderer(parseCrowd(await (await fetch('/models/crownfall/crowd/raider.bin')).arrayBuffer()), N);
scene.add(horde.mesh);
const units = Array.from({ length: N }, (_, i) => ({
  t: (i / N) * 0.92,
  lateral: ((i * 7919) % 100) / 100 - 0.5,
  speed: 2.6 + ((i * 104729) % 100) / 100,
  phase: (i * 2.399) % (Math.PI * 2),
}));
horde.count = N;

// Dropped coins: one more instanced draw, spinning in place.
const COINS = 60;
const coins = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.28, 0.28, 0.08, 10),
  new THREE.MeshLambertMaterial({ color: 0xfbbf24, emissive: 0x8a5a00 }),
  COINS
);
coins.frustumCulled = false;
scene.add(coins);
const coinSpots = Array.from({ length: COINS }, (_, i) => lutPos[Math.floor((i / COINS) * LUT)].clone().add(new THREE.Vector3(2.6, 0.3, 0)));
const dummy = new THREE.Object3D();

const panel = document.createElement('pre');
panel.style.cssText = 'position:fixed;top:8px;left:8px;margin:0;padding:8px 10px;background:#000a;color:#fff;font:13px/1.4 monospace;border-radius:6px';
document.body.appendChild(panel);

const frameMs: number[] = [];
const start = performance.now();
let last = start;
let done = false;

function frame(now: number): void {
  // rAF can hand the first frame a timestamp from before the script started.
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  const elapsed = now - start;
  if (!done && elapsed > WARMUP_MS) frameMs.push(now - last);
  last = now;

  for (let i = 0; i < N; i++) {
    const u = units[i];
    u.t += (u.speed * dt) / roadLength;
    if (u.t > 1) u.t -= 1;
    const k = Math.floor(u.t * LUT);
    const p = lutPos[k];
    const f = lutFacing[k];
    const off = u.lateral * 3.2;
    horde.setInstance(i, p.x + Math.cos(f) * off, p.z - Math.sin(f) * off, f, 1, u.phase);
  }
  horde.flush();
  horde.update(elapsed / 1000);

  for (let i = 0; i < COINS; i++) {
    dummy.position.copy(coinSpots[i]);
    dummy.rotation.set(Math.PI / 2, 0, elapsed / 300 + i);
    dummy.updateMatrix();
    coins.setMatrixAt(i, dummy.matrix);
  }
  coins.instanceMatrix.needsUpdate = true;

  renderer.render(scene, camera);

  if (!done && elapsed > WARMUP_MS + MEASURE_MS) {
    done = true;
    const sorted = [...frameMs].sort((a, b) => a - b);
    const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    const result = {
      n: N,
      frames: sorted.length,
      p50: +(1000 / at(0.5)).toFixed(1),
      p10: +(1000 / at(0.9)).toFixed(1),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      viewport: `${innerWidth}x${innerHeight}@${renderer.getPixelRatio()}`,
    };
    (window as unknown as { __hordeBench: typeof result }).__hordeBench = result;
    panel.textContent = `soldiers ${result.n}\np50 ${result.p50} fps\np10 ${result.p10} fps\ndraw calls ${result.drawCalls}\ntriangles ${result.triangles}\n${result.viewport}`;
  } else if (!done) {
    panel.textContent = `soldiers ${N}\nmeasuring… ${Math.max(0, Math.ceil((WARMUP_MS + MEASURE_MS - elapsed) / 1000))}s`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
