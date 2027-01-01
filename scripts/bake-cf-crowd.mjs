/**
 * Bakes KayKit characters (CC0, public/models/crownfall) and GreyFrogGames' Flying Bat (CC BY 4.0,
 * credited in public/models/crownfall/FLYING-BAT-LICENSE.txt) into the small files Crownfall's
 * instanced crowds are drawn from: public/models/crownfall/crowd/<name>.bin.
 *
 * Each file is one merged, simplified mesh, recoloured per vertex (no texture), with its real
 * skeletal clip sampled into FRAMES poses. src/games/crownfall/horde.ts plays them on the GPU.
 *
 * Run by hand after changing a spec: node scripts/bake-cf-crowd.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const FRAMES = 12;
const HEIGHT = 1.3;
const DIR = new URL('../public/models/crownfall/', import.meta.url);

/** Shades a target colour by how light the source texel is, so the painted folds and edges survive. */
const shade = (hex, gain) => (lum) => new THREE.Color(hex).multiplyScalar(Math.min(1.3, (0.1 + lum * gain) ** 1.4));
const isGrey = (h) => h.s < 0.2;
const isGreen = (h) => h.s >= 0.2 && h.h > 0.2 && h.h < 0.55;
const isPurple = (h) => h.s >= 0.15 && h.h > 0.55 && h.h < 0.95;

const KEEP_SMOOTH = /Helmet|Hooded|Hat$/;
const BODY = ['ArmLeft', 'ArmRight', 'Body', 'LegLeft', 'LegRight'];
const knight = [...BODY, 'Head', 'Helmet'].map((p) => `Knight_${p}`);
const rogue = [...BODY, 'Head_Hooded'].map((p) => `Rogue_${p}`);
const mage = [...BODY, 'Head', 'Hat'].map((p) => `Mage_${p}`);

const SPECS = [
  { name: 'raider', file: 'Knight.glb', parts: [...knight, '1H_Sword'], clip: 'Running_A', triangles: 1300, recolor: [[isGrey, shade(0xe0281f, 1.7), /Sword/]] },
  { name: 'shield', file: 'Knight.glb', parts: [...knight, 'Rectangle_Shield', 'Knight_Cape'], clip: 'Running_A', triangles: 1300, recolor: [[isGrey, shade(0x9f1d2b, 1.7)]] },
  { name: 'runner', file: 'Rogue_Hooded.glb', parts: [...rogue, 'Knife'], clip: 'Running_B', triangles: 1300, recolor: [[isGreen, shade(0xf97316, 2.2)]] },
  { name: 'archer', file: 'Rogue_Hooded.glb', parts: [...rogue, '2H_Crossbow'], clip: '2H_Ranged_Shoot', triangles: 2400, recolor: [[isGreen, shade(0x2563eb, 2.4)]] },
  { name: 'wizard', file: 'Mage.glb', parts: [...mage, '2H_Staff'], clip: 'Spellcast_Shoot', triangles: 2400, recolor: [[isPurple, shade(0x38bdf8, 2.0)]] },
  // Each part has its own triangle budget and flat colour: the source is black and 40,000 triangles.
  {
    name: 'bat', file: '../../../scripts/assets/FlyingBat.glb', clip: 'Fly', scale: 32,
    paint: {
      Body002: [260, 0x7a3fc4, 0.0012], Cube007: [140, 0x7a3fc4], Cube007_1: [70, 0xe0559a], Head002: [420, 0x7a3fc4],
      Sphere002: [90, 0xffffff], Sphere002_1: [160, 0xffd43b], Sphere002_2: [70, 0x1d0f2e], Nose002: [30, 0x1d0f2e],
      Feet002: [50, 0x3b1d63], WingFrame002: [420, 0x4b2484], Wings002: [384, 0xd63d86],
    },
  },
];

/**
 * One index per position, so parts split along texture seams still simplify as one surface. A bigger
 * `cell` also merges neighbours: the bat's fur is loose tufts the simplifier cannot join by itself.
 */
function weld(index, flat, cell = 1e-5) {
  const first = new Map();
  const merged = index.map((v) => {
    const key = [0, 1, 2].map((a) => Math.round(flat[v * 3 + a] / cell)).join();
    if (!first.has(key)) first.set(key, v);
    return first.get(key);
  });
  return merged.filter((_, i) => {
    const [a, b, c] = merged.subarray(i - (i % 3), i - (i % 3) + 3);
    return a !== b && b !== c && a !== c;
  });
}

/** The atlases are plain 8-bit, non-interlaced PNGs. */
function decodePng(buf) {
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const [depth, type, , , interlace] = buf.subarray(24, 29);
  const ch = { 0: 1, 2: 3, 3: 1, 6: 4 }[type];
  if (depth !== 8 || interlace || !ch) throw new Error(`unsupported PNG: depth ${depth}, type ${type}`);
  const idat = [];
  let plte = null;
  for (let at = 8; at < buf.length; ) {
    const len = buf.readUInt32BE(at);
    const tag = buf.toString('latin1', at + 4, at + 8);
    if (tag === 'IDAT') idat.push(buf.subarray(at + 8, at + 8 + len));
    if (tag === 'PLTE') plte = buf.subarray(at + 8, at + 8 + len);
    at += len + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const px = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[y * stride + x - ch] : 0;
      const b = y ? px[(y - 1) * stride + x] : 0;
      const c = x >= ch && y ? px[(y - 1) * stride + x - ch] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      px[y * stride + x] = raw[y * (stride + 1) + 1 + x] + [0, a, b, (a + b) >> 1, paeth][filter];
    }
  }
  return (u, v) => {
    const i = Math.min(h - 1, Math.floor((v - Math.floor(v)) * h)) * stride + Math.min(w - 1, Math.floor((u - Math.floor(u)) * w)) * ch;
    const rgb = plte ? plte.subarray(px[i] * 3, px[i] * 3 + 3) : px.subarray(i, i + 3);
    return new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
  };
}

/** Node has no image decoder, so the textures are pulled out and read by decodePng instead. */
async function loadCharacter(file) {
  const buf = readFileSync(new URL(file, DIR));
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const bin = buf.subarray(20 + jsonLen + 8);
  const view = json.bufferViews[json.images[0].bufferView];
  const sample = decodePng(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
  delete json.images;
  delete json.textures;
  for (const m of json.materials) delete m.pbrMetallicRoughness?.baseColorTexture;
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + text.length + 8 + bin.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const glb = Buffer.concat([head, text, buf.subarray(20 + jsonLen)]);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length), '');
  return { gltf, sample };
}

function bake({ gltf, sample }, spec) {
  const meshes = (spec.parts ?? Object.keys(spec.paint)).map((name) => {
    const mesh = gltf.scene.getObjectByName(name);
    if (!mesh?.isMesh) throw new Error(`${spec.file} has no mesh ${name}`);
    return mesh;
  });
  const clip = gltf.animations.find((a) => a.name === spec.clip);
  if (!clip) throw new Error(`${spec.file} has no clip ${spec.clip}`);
  const trianglesOf = (list) => list.reduce((n, m) => n + m.geometry.index.count / 3, 0);
  const fullTriangles = trianglesOf(meshes);
  // Headgear is most of what the high camera sees, so it keeps its full, smooth shape.
  const smooth = meshes.filter((m) => KEEP_SMOOTH.test(m.name));
  const ratio = (spec.triangles - trianglesOf(smooth)) / (fullTriangles - trianglesOf(smooth));

  const colors = [];
  const indices = [];
  const picks = []; // per output vertex: [mesh, source vertex]
  for (const mesh of meshes) {
    const { position, uv } = mesh.geometry.attributes;
    const flat = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) flat.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
    const [budget, flatColor, cell] = spec.paint?.[mesh.name] ?? [];
    let src = Uint32Array.from(mesh.geometry.index.array);
    if (budget) src = weld(src, flat, cell);
    const want = budget ? Math.min(budget * 3, src.length) : smooth.includes(mesh) ? src.length : Math.floor((src.length * ratio) / 3) * 3;
    const [kept] = want < src.length ? MeshoptSimplifier.simplify(src, flat, 3, want, budget ? 1 : 0.08, budget ? ['Prune'] : []) : [src];
    const slot = new Map();
    for (const v of kept) {
      if (!slot.has(v)) {
        slot.set(v, picks.length);
        picks.push([mesh, v]);
        let c = flatColor === undefined ? sample(uv.getX(v), uv.getY(v)) : new THREE.Color(flatColor);
        const hsl = c.getHSL({}, THREE.SRGBColorSpace);
        for (const [match, paint, except] of spec.recolor ?? []) if (match(hsl) && !except?.test(mesh.name)) c = paint(hsl.l);
        colors.push(...[c.r, c.g, c.b].map((k) => Math.round(Math.min(1, Math.sqrt(k)) * 255)));
      }
      indices.push(slot.get(v));
    }
  }

  const mixer = new THREE.AnimationMixer(gltf.scene);
  mixer.clipAction(clip).play();
  const positions = [];
  const normals = [];
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (let f = 0; f < FRAMES; f++) {
    mixer.setTime((clip.duration * f) / FRAMES);
    gltf.scene.updateMatrixWorld(true);
    for (const [mesh, v] of picks) {
      const normal = mesh.geometry.attributes.normal;
      mesh.getVertexPosition(v, p).applyMatrix4(mesh.matrixWorld);
      // The normal is skinned by moving a second point a hair along it.
      q.fromBufferAttribute(mesh.geometry.attributes.position, v).addScaledVector(new THREE.Vector3().fromBufferAttribute(normal, v), 1e-3);
      if (mesh.isSkinnedMesh) mesh.applyBoneTransform(v, q);
      q.applyMatrix4(mesh.matrixWorld).sub(p).normalize();
      positions.push(p.x, p.y, p.z);
      normals.push(q.x, q.y, q.z);
    }
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(gltf.scene);

  // Feet on the ground, HEIGHT tall, centred on frame 0. A flyer keeps its body at the origin instead.
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 1; i < picks.length * 3; i += 3) {
    minY = Math.min(minY, positions[i]);
    maxY = Math.max(maxY, positions[i]);
  }
  if (spec.scale) minY = 0;
  const k = spec.scale ?? HEIGHT / (maxY - minY);
  for (let i = 0; i < positions.length; i++) positions[i] = (positions[i] - (i % 3 === 1 ? minY : 0)) * k;
  const range = positions.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

  // Layout read by parseCrowd: u32 vertices, indices, frames; f32 range; i16 positions; u16 indices; i8 normals; u8 colours (gamma 2).
  const head = Buffer.alloc(16);
  head.writeUInt32LE(picks.length, 0);
  head.writeUInt32LE(indices.length, 4);
  head.writeUInt32LE(FRAMES, 8);
  head.writeFloatLE(range, 12);
  const out = Buffer.concat([
    head,
    Buffer.from(Int16Array.from(positions, (x) => Math.round((x / range) * 32767)).buffer),
    Buffer.from(Uint16Array.from(indices).buffer),
    Buffer.from(Int8Array.from(normals, (x) => Math.round(x * 127)).buffer),
    Buffer.from(Uint8Array.from(colors).buffer),
  ]);
  writeFileSync(new URL(`crowd/${spec.name}.bin`, DIR), out);
  console.log(spec.name, `${fullTriangles} -> ${indices.length / 3} triangles, ${picks.length} vertices, ${Math.round(out.length / 1024)} KB, clip ${clip.duration.toFixed(2)}s`);
}

await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
mkdirSync(new URL('crowd/', DIR), { recursive: true });
for (const spec of SPECS) bake(await loadCharacter(spec.file), spec);
