/**
 * The road at night: sky, wet asphalt, lit windows, sodium lamps and wrecks.
 *
 * Every texture is drawn here, so the look costs no download. Every piece is a direct child of its
 * segment and shares one of a dozen materials, so `mergeStaticByMaterial` bakes a segment down to one
 * submission per material: the street carries more in it than the daylight one for fewer draw calls.
 *
 * The lamps are not lights. A real light per lamp would be paid for by every pixel of every body on the
 * screen, so a lamp is a bright bulb, a halo, and a pool painted on the road with additive blending.
 */

import * as THREE from 'three';
import type { CityId } from './cities';
import { createSignTexture, getCityVisualTheme } from './environment';
import { mergeStaticByMaterial } from './segmentMerge';

const SODIUM = 0xff8a2b;
const HEADLIGHT = 0xfff0cf;
const TAIL = 0xff2a22;
const FIRE = 0xff6a1f;

/** Repeatable 0..1 noise, so a street is the same street on every run. */
const hash = (a: number, b = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')!];
}

function toTexture(canvas: HTMLCanvasElement, srgb: boolean, repeat = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** What wet asphalt and car glass reflect: a dark sky with a moon in it and a row of lamps. */
export function createNightEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x0b1322);
  const panel = (w: number, h: number, color: number, power: number, at: [number, number, number]) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })
    );
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
  };
  panel(7, 7, 0xb8d0ff, 5, [-12, 18, -14]);
  for (let i = 0; i < 4; i++) {
    panel(1.6, 1.2, SODIUM, 9, [-8, 6, -4 - i * 7]);
    panel(1.6, 1.2, SODIUM, 9, [8, 6, -8 - i * 7]);
  }
  panel(40, 5, 0x3a2a22, 1, [0, 1, -26]);
  const target = pmrem.fromScene(env, 0.03);
  env.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  pmrem.dispose();
  return target.texture;
}

/** The far end of the road: a moon in haze, the pyramids, a minaret skyline and the glow of a fire. */
export function createNightSkyBackdrop(cityId: CityId): THREE.Mesh {
  const [canvas, ctx] = canvas2d(512, 512);
  const theme = getCityVisualTheme(cityId);

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#04070f');
  grad.addColorStop(0.45, '#0a1426');
  grad.addColorStop(0.7, '#1b2740');
  grad.addColorStop(0.81, '#3d3035');
  grad.addColorStop(1, '#0d1522');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 150; i++) {
    ctx.fillStyle = `rgba(214, 228, 255, ${(0.15 + hash(i, 3) * 0.6).toFixed(2)})`;
    const size = hash(i, 4) > 0.9 ? 2 : 1;
    ctx.fillRect(hash(i, 1) * 512, hash(i, 2) * 300, size, size);
  }

  const glow = (x: number, y: number, r: number, color: string, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${color}, ${alpha})`);
    g.addColorStop(1, `rgba(${color}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  glow(222, 282, 120, '150, 180, 235', 0.42);
  ctx.fillStyle = '#e8eefc';
  ctx.beginPath();
  ctx.arc(222, 282, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(150, 166, 196, 0.5)';
  for (const [x, y, r] of [[217, 278, 4], [228, 287, 3], [225, 275, 2]]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (theme?.pyramids) {
    for (const [x1, x2, x3, top] of [[150, 226, 302, 330], [262, 322, 382, 352]]) {
      ctx.fillStyle = '#141b2a';
      ctx.beginPath();
      ctx.moveTo(x1, 420);
      ctx.lineTo(x2, top);
      ctx.lineTo(x3, 420);
      ctx.fill();
      // The moonlit face, which is what makes a triangle read as a pyramid.
      ctx.fillStyle = '#2a354c';
      ctx.beginPath();
      ctx.moveTo(x1, 420);
      ctx.lineTo(x2, top);
      ctx.lineTo(x2 - (x2 - x1) * 0.25, 420);
      ctx.fill();
    }
  }
  glow(330, 415, 95, '255, 116, 40', 0.5);

  let x = 0;
  for (let i = 0; x < 512; i++) {
    const w = 18 + hash(i, 7) * 26;
    // Low in the middle, so the pyramids and the moon stay in the gap at the end of the road.
    const middle = Math.abs(x + w / 2 - 256) < 85;
    const h = middle ? 8 + hash(i, 8) * 14 : 40 + hash(i, 8) * 85;
    ctx.fillStyle = '#080d17';
    ctx.fillRect(x, 420 - h, w, h + 92);
    if (!middle && i % 4 === 1) {
      ctx.fillRect(x + w / 2 - 3, 420 - h - 46, 6, 48);
      ctx.fillRect(x + w / 2 - 6, 420 - h - 28, 12, 3);
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - 5, 420 - h - 45);
      ctx.lineTo(x + w / 2, 420 - h - 60);
      ctx.lineTo(x + w / 2 + 5, 420 - h - 45);
      ctx.fill();
    }
    for (let wy = 426 - h; wy < 414; wy += 9) {
      for (let wx = x + 3; wx < x + w - 5; wx += 6) {
        if (hash(wx, wy) < 0.1) {
          ctx.fillStyle = 'rgba(255, 190, 110, 0.7)';
          ctx.fillRect(wx, wy, 2, 3);
        }
      }
    }
    x += w;
  }

  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(115, 72),
    new THREE.MeshBasicMaterial({ map: toTexture(canvas, true), fog: false, depthWrite: false })
  );
  backdrop.position.set(0, 21, -76);
  return backdrop;
}

/** Asphalt at 512x1024 per segment: patched, stained, with standing water the torch can catch. */
function createAsphalt(): { map: THREE.Texture; roughnessMap: THREE.Texture } {
  const W = 512;
  const H = 1024;
  const [cc, c] = canvas2d(W, H);
  const [rc, r] = canvas2d(W, H);
  c.fillStyle = '#34373d';
  c.fillRect(0, 0, W, H);
  r.fillStyle = '#a8a8a8';
  r.fillRect(0, 0, W, H);

  // Drawn at both ends as well, so nothing is cut where one segment meets the next.
  const wrapped = (y: number, draw: (y: number) => void) => [y - H, y, y + H].forEach(draw);

  for (let i = 0; i < 46; i++) {
    const x = hash(i, 11) * W;
    const rad = 40 + hash(i, 12) * 90;
    wrapped(hash(i, 13) * H, (y) => {
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      const dark = i % 3 !== 0;
      g.addColorStop(0, dark ? 'rgba(12, 13, 16, 0.42)' : 'rgba(110, 104, 94, 0.2)');
      g.addColorStop(1, dark ? 'rgba(12, 13, 16, 0)' : 'rgba(110, 104, 94, 0)');
      c.fillStyle = g;
      c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    });
  }
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = i % 2 ? 'rgba(190, 190, 184, 0.10)' : 'rgba(0, 0, 0, 0.24)';
    const s = 1 + (i % 3 === 0 ? 1 : 0);
    c.fillRect(hash(i, 21) * W, hash(i, 22) * H, s, s);
  }
  for (const cx of [110, 256, 402]) {
    for (const dx of [-26, 14]) {
      c.fillStyle = 'rgba(8, 9, 12, 0.26)';
      c.fillRect(cx + dx, 0, 16, H);
      r.fillStyle = 'rgba(70, 70, 70, 0.55)';
      r.fillRect(cx + dx, 0, 16, H);
    }
  }
  for (let i = 0; i < 5; i++) {
    c.fillStyle = 'rgba(14, 15, 18, 0.5)';
    c.fillRect(50 + hash(i, 31) * 330, 60 + hash(i, 32) * 800, 50 + hash(i, 33) * 70, 50 + hash(i, 34) * 80);
  }
  c.strokeStyle = 'rgba(4, 5, 7, 0.75)';
  for (let i = 0; i < 16; i++) {
    let x = hash(i, 41) * W;
    let y = 60 + hash(i, 42) * (H - 260);
    c.lineWidth = 1 + hash(i, 43) * 2;
    c.beginPath();
    c.moveTo(x, y);
    for (let s = 0; s < 9; s++) {
      x += (hash(i, 50 + s) - 0.5) * 38;
      y += 8 + hash(i, 60 + s) * 14;
      c.lineTo(x, y);
    }
    c.stroke();
  }

  // Worn paint: the lanes have to survive the dark, so they are chipped rather than faded.
  c.fillStyle = '#b8922e';
  for (const x of [26, 38, W - 34, W - 45]) c.fillRect(x, 0, 6, H);
  c.fillStyle = '#c9ccd0';
  for (let y = 21; y < H; y += 128) {
    c.fillRect(178, y, 9, 66);
    c.fillRect(325, y, 9, 66);
  }
  for (let i = 0; i < 900; i++) {
    const lane = [26, 38, 178, 325, W - 34, W - 45][i % 6];
    c.fillStyle = 'rgba(38, 40, 46, 0.85)';
    c.fillRect(lane + hash(i, 71) * 9, hash(i, 72) * H, 1 + hash(i, 73) * 3, 1 + hash(i, 74) * 5);
  }

  // Standing water, built from soft overlapping blots. A hard-edged dark ellipse reads as a hole in the
  // road: water is told by its shine and by a sheen of sky, not by an outline.
  for (let i = 0; i < 6; i++) {
    const px = 70 + hash(i, 81) * 370;
    const py = hash(i, 84) * H;
    for (let k = 0; k < 7; k++) {
      const x = px + (hash(i * 9 + k, 85) - 0.5) * 70;
      const rad = 20 + hash(i * 9 + k, 87) * 34;
      wrapped(py + (hash(i * 9 + k, 86) - 0.5) * 150, (y) => {
        for (const [ctx, rgb, alpha] of [[c, '62, 78, 104', 0.16], [r, '104, 104, 104', 0.34]] as const) {
          const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
          g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
          g.addColorStop(0.55, `rgba(${rgb}, ${alpha * 0.7})`);
          g.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = g;
          ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
      });
    }
  }

  const map = toTexture(cc, true, true);
  map.anisotropy = 4;
  return { map, roughnessMap: toTexture(rc, false, true) };
}

/** A tiling grain for the asphalt, so the torch breaks up on it instead of sliding over a flat plane. */
function createGrainNormal(): THREE.Texture {
  const N = 128;
  const [canvas, ctx] = canvas2d(N, N);
  const height = (x: number, y: number) => {
    const X = ((x % N) + N) % N;
    const Y = ((y % N) + N) % N;
    return hash(X, Y) * 0.55 + hash(X >> 1, (Y >> 1) + 500) * 0.8 + hash(X >> 2, (Y >> 2) + 900) * 0.6;
  };
  const image = ctx.getImageData(0, 0, N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (height(x - 1, y) - height(x + 1, y)) * 0.7;
      const dy = (height(x, y - 1) - height(x, y + 1)) * 0.7;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * N + x) * 4;
      image.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      image.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      image.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const tex = toTexture(canvas, false, true);
  tex.repeat.set(9, 20);
  return tex;
}

/** Cairo brick and concrete, mostly dark, with a few rooms where the light was left on. */
function createFacade(variant: number): { map: THREE.Texture; emissiveMap: THREE.Texture } {
  const W = 256;
  const H = 512;
  const [cc, c] = canvas2d(W, H);
  const [ec, e] = canvas2d(W, H);
  c.fillStyle = ['#6d5847', '#5f5a53', '#74533f'][variant];
  c.fillRect(0, 0, W, H);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, W, H);

  if (variant !== 1) {
    for (let y = 0; y < H; y += 6) {
      for (let x = (y / 6) % 2 ? -6 : 0; x < W; x += 12) {
        c.fillStyle = `rgba(20, 10, 6, ${(0.1 + hash(x, y) * 0.24).toFixed(2)})`;
        c.fillRect(x, y, 11, 5);
      }
    }
  }
  for (let i = 0; i < 34; i++) {
    const x = hash(i, variant + 1) * W;
    const top = hash(i, variant + 5) * 360;
    const run = 40 + hash(i, variant + 9) * 130;
    const g = c.createLinearGradient(0, top, 0, top + run);
    g.addColorStop(0, 'rgba(10, 9, 9, 0.45)');
    g.addColorStop(1, 'rgba(10, 9, 9, 0)');
    c.fillStyle = g;
    c.fillRect(x, top, 4 + hash(i, 3) * 14, run);
  }
  c.fillStyle = '#4b4641';
  for (let y = 0; y < 430; y += 54) c.fillRect(0, y, W, 7);

  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 4; col++) {
      const x = 16 + col * 60;
      const y = 16 + row * 54;
      c.fillStyle = '#17171a';
      c.fillRect(x, y, 34, 30);
      const seed = hash(row * 7 + col, variant * 3 + 17);
      if (seed < 0.17) {
        const cold = seed < 0.035;
        const g = e.createLinearGradient(0, y, 0, y + 28);
        g.addColorStop(0, cold ? '#9fc4ff' : '#ffc27a');
        g.addColorStop(1, cold ? '#31507f' : '#8a4a1c');
        e.fillStyle = g;
        e.fillRect(x + 2, y + 2, 30, 26);
        e.fillStyle = '#000000';
        e.fillRect(x + 16, y, 2, 30);
        if (hash(row, col + 40) > 0.5) e.fillRect(x + 2, y + 2, 30, 6 + hash(col, row) * 12);
      } else if (seed > 0.55) {
        // Closed wooden shutters.
        c.fillStyle = ['#2f4238', '#41332a', '#2d3a48'][variant];
        c.fillRect(x, y, 34, 30);
        c.fillStyle = 'rgba(0, 0, 0, 0.4)';
        for (let s = 2; s < 30; s += 4) c.fillRect(x, y + s, 34, 2);
        c.fillRect(x + 16, y, 2, 30);
      }
    }
  }
  // Rolled-down shop shutters at street level.
  for (let col = 0; col < 3; col++) {
    c.fillStyle = ['#4a4d50', '#3b4650', '#54483f'][(col + variant) % 3];
    c.fillRect(8 + col * 83, 420, 74, 92);
    c.fillStyle = 'rgba(0, 0, 0, 0.35)';
    for (let y = 424; y < H; y += 6) c.fillRect(8 + col * 83, y, 74, 2);
  }
  return { map: toTexture(cc, true), emissiveMap: toTexture(ec, true) };
}

function createBarrier(): THREE.Texture {
  const [canvas, c] = canvas2d(512, 64);
  c.fillStyle = '#6b675f';
  c.fillRect(0, 0, 512, 64);
  c.fillStyle = '#9c7a1f';
  c.fillRect(0, 8, 512, 15);
  c.fillStyle = '#191a1d';
  for (let x = -16; x < 512; x += 40) {
    c.beginPath();
    c.moveTo(x, 23);
    c.lineTo(x + 15, 8);
    c.lineTo(x + 33, 8);
    c.lineTo(x + 18, 23);
    c.fill();
  }
  for (let i = 0; i < 260; i++) {
    c.fillStyle = i % 3 ? 'rgba(14, 13, 12, 0.3)' : 'rgba(150, 142, 128, 0.18)';
    c.fillRect(hash(i, 1) * 512, hash(i, 2) * 64, 3 + hash(i, 3) * 20, 1 + hash(i, 4) * 7);
  }
  return toTexture(canvas, true);
}

/** A soft round falloff. Every glow in the street is this one image, tinted per vertex. */
function createGlow(): THREE.Texture {
  const [canvas, ctx] = canvas2d(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.18, 'rgba(255, 255, 255, 0.62)');
  g.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return toTexture(canvas, true);
}

/** Gives a geometry one flat vertex colour, so pieces of different colours can share a material. */
function tint<T extends THREE.BufferGeometry>(geometry: T, hex: number, power = 1): T {
  const color = new THREE.Color(hex).multiplyScalar(power);
  const count = geometry.getAttribute('position').count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([color.r, color.g, color.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geometry;
}

/** A side view pulled across the width of the car, with its corners rounded off. */
function extrudeProfile(points: [number, number][], width: number, bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geometry.translate(0, 0, -(width - bevel * 2) / 2);
  geometry.rotateY(-Math.PI / 2);
  return geometry;
}

const CAR_BODY: [number, number][] = [
  [-2.0, 0.32], [-2.05, 0.72], [-1.85, 0.9], [-1.0, 0.97], [1.15, 0.97], [2.0, 0.82], [2.08, 0.6], [2.0, 0.32],
];
const CAR_CABIN: [number, number][] = [[-1.45, 0.95], [-0.95, 1.42], [0.35, 1.46], [1.1, 0.95]];
const CAR_ROOF: [number, number][] = [[-0.92, 1.42], [-0.85, 1.48], [0.28, 1.51], [0.38, 1.45]];

/** The street, in the shape the engine expects: four segments, each with an optional `overhead` piece. */
export function buildNightHighwaySegments(segLen: number, cityId: CityId): THREE.Group[] {
  const theme = getCityVisualTheme(cityId);
  const roadMat = new THREE.MeshStandardMaterial({
    ...createAsphalt(),
    normalMap: createGrainNormal(),
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: 0.95,
    metalness: 0.05,
  });
  const barrierMat = new THREE.MeshStandardMaterial({ map: createBarrier(), roughness: 0.8, metalness: 0.05 });
  const facadeMats = [0, 1, 2].map(
    (v) =>
      new THREE.MeshStandardMaterial({
        ...createFacade(v),
        emissive: 0xffffff,
        emissiveIntensity: 1.25,
        roughness: 0.92,
      })
  );
  // Everything solid that needs no picture: pavement, poles, balconies, bodywork, tyres.
  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.12 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.12, metalness: 0.85 });
  const bulbMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const glowMat = new THREE.MeshBasicMaterial({
    map: createGlow(),
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const signMat = new THREE.MeshBasicMaterial({
    map: createSignTexture(
      theme?.gantryTitle ?? '',
      theme?.gantrySubtitle ?? '',
      theme?.gantryBg ?? '#1c1917',
      theme?.gantryAccent ?? '#fbbf24'
    ),
    color: 0x9a948a,
  });
  const billboardMat = new THREE.MeshBasicMaterial({
    map: createSignTexture(theme?.billboardTitle ?? '', theme?.billboardSub ?? '', '#111827', '#f59e0b'),
    color: 0xc9c2b4,
  });

  const segments: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.position.z = 12 - i * segLen;

    const add = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      at: [number, number, number],
      turn: [number, number, number] = [0, 0, 0]
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...at);
      mesh.rotation.set(...turn);
      seg.add(mesh);
      return mesh;
    };
    const box = (w: number, h: number, d: number, hex: number, at: [number, number, number], turn?: [number, number, number]) =>
      add(tint(new THREE.BoxGeometry(w, h, d), hex), solidMat, at, turn);
    /** A pool of light lying on the ground. */
    const pool = (w: number, d: number, hex: number, power: number, x: number, z: number, y = 0.03) =>
      add(tint(new THREE.PlaneGeometry(w, d), hex, power), glowMat, [x, y, z], [-Math.PI / 2, 0, 0]);
    /** A halo standing up, tipped to face a camera that looks down the road from above. */
    const halo = (size: number, hex: number, power: number, at: [number, number, number]) =>
      add(tint(new THREE.PlaneGeometry(size, size), hex, power), glowMat, at, [-0.4, 0, 0]);

    const road = add(new THREE.PlaneGeometry(10.6, segLen), roadMat, [0, 0, 0], [-Math.PI / 2, 0, 0]);
    road.receiveShadow = true;

    for (const side of [-1, 1]) {
      const s = i * 10 + (side > 0 ? 5 : 0);
      const barrier = add(new THREE.BoxGeometry(0.62, 0.92, segLen), barrierMat, [side * 5.05, 0.46, 0]);
      barrier.receiveShadow = true;
      box(3.4, 0.35, segLen, 0x4a4844, [side * 7, 0.175, 0]);

      for (let b = 0; b < 2; b++) {
        const height = 9 + hash(s, b + 1) * 9;
        const depth = segLen * 0.46;
        const z = (b === 0 ? -1 : 1) * segLen * 0.25;
        add(new THREE.BoxGeometry(5.6, height, depth), facadeMats[(i + b + (side > 0 ? 1 : 0)) % 3], [side * 10.6, height / 2, z]);
        box(5.9, 0.4, depth + 0.25, 0x3a3632, [side * 10.6, height + 0.15, z]);
        // Balconies and air conditioners: the clutter that makes a wall an apartment block.
        for (let k = 0; k < 7; k++) {
          const y = 3.1 + Math.floor(hash(s + k, b + 20) * ((height - 4) / 1.7)) * 1.7;
          const at = z + (hash(s + k, b + 30) - 0.5) * (depth - 2);
          if (k < 3) {
            box(0.9, 0.12, 2.1, 0x57504a, [side * 7.4, y, at]);
            box(0.06, 0.62, 2.1, 0x2b2927, [side * 6.98, y + 0.36, at]);
          } else {
            box(0.42, 0.5, 0.8, 0x8b8a84, [side * 7.62, y + 0.5, at]);
          }
        }
        box(1.2, 0.08, depth - 1.5, [0x6b2a22, 0x2c4a3d, 0x6a5426][(i + b) % 3], [side * 7.25, 2.55, z], [0, 0, side * 0.28]);
      }

      // Lamps are staggered, and two of the eight are dead, so the road goes from light to dark and back.
      const lampZ = side < 0 ? -6 : 6;
      add(tint(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6), 0x2f3338), solidMat, [side * 5.65, 3.1, lampZ]);
      box(1.7, 0.1, 0.1, 0x2f3338, [side * 4.9, 6.15, lampZ]);
      box(0.62, 0.14, 0.32, 0x2f3338, [side * 4.2, 6.14, lampZ]);
      const lit = !((i === 1 && side > 0) || (i === 2 && side < 0));
      if (lit) {
        add(tint(new THREE.BoxGeometry(0.5, 0.06, 0.24), SODIUM, 1.6), bulbMat, [side * 4.2, 6.05, lampZ]);
        halo(2.6, SODIUM, 0.75, [side * 4.2, 6.0, lampZ + 0.1]);
        pool(9, 12, SODIUM, 0.62, side * 2.9, lampZ);
        // The long smear a lamp leaves on a wet road, on the side facing the camera.
        pool(1.3, 10, SODIUM, 0.55, side * 3.6, lampZ + 4, 0.04);
        pool(5, 8, SODIUM, 0.7, side * 6.6, lampZ, 0.37);
      }
    }

    // One sedan a segment, slewed on the pavement with its lights still on, and one burnt-out shell.
    const car = (side: number, z: number, yaw: number, paint: number, burnt: boolean) => {
      const place = new THREE.Matrix4()
        .makeRotationY(yaw)
        .setPosition(side * 6.75, 0.35 - (burnt ? 0.12 : 0), z);
      const part = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
        geometry.applyMatrix4(place);
        seg.add(new THREE.Mesh(geometry, material));
      };
      // ExtrudeGeometry has no index and the boxes do; a merge needs them to agree.
      const solid = (geometry: THREE.BufferGeometry, hex: number) => part(indexed(tint(geometry, hex)), solidMat);
      solid(extrudeProfile(CAR_BODY, 1.78, 0.09), paint);
      solid(extrudeProfile(CAR_ROOF, 1.4, 0.04), paint);
      if (burnt) solid(extrudeProfile(CAR_CABIN, 1.36, 0.04), 0x080808);
      else part(indexed(extrudeProfile(CAR_CABIN, 1.46, 0.05)), glassMat);
      for (const wx of [-0.82, 0.82]) {
        for (const wz of [-1.25, 1.28]) {
          const wheel = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 12);
          wheel.rotateZ(Math.PI / 2);
          wheel.translate(wx, 0.33, wz);
          solid(wheel, 0x111214);
        }
      }
      if (burnt) return;
      for (const lx of [-0.6, 0.6]) {
        const head = new THREE.BoxGeometry(0.36, 0.14, 0.08).translate(lx, 0.66, 2.1);
        part(tint(head, HEADLIGHT, 1.5), bulbMat);
        const tail = new THREE.BoxGeometry(0.36, 0.13, 0.08).translate(lx, 0.74, -2.06);
        part(tint(tail, TAIL, 1.3), bulbMat);
      }
    };
    const side = i % 2 === 0 ? -1 : 1;
    const z = i % 2 === 0 ? 3.5 : -4;
    // Odd segments face the player, so their headlights spill towards him; even ones show tail lights.
    const facing = i % 2 === 1;
    car(side, z, (facing ? 0 : Math.PI) + side * 0.16, [0x8c8f94, 0x7a1f1c, 0xb9b3a4, 0x24384f][i], false);
    if (facing) {
      halo(1.5, HEADLIGHT, 0.5, [side * 6.6, 1.05, z + 2.4]);
      pool(3.6, 8, HEADLIGHT, 0.42, side * 6.4, z + 5.4, 0.38);
      pool(4.6, 9, HEADLIGHT, 0.2, side * 3.6, z + 6);
    } else {
      halo(1.9, TAIL, 0.75, [side * 6.75, 1.1, z + 2.4]);
      pool(4.4, 5, TAIL, 0.34, side * 6.2, z + 3.2, 0.38);
      pool(3.4, 5, TAIL, 0.2, side * 3.8, z + 3.2);
    }
    if (i === 1 || i === 3) {
      car(-side, 6, side * 0.5, 0x1a1715, true);
      halo(3.2, FIRE, 0.7, [-side * 6.7, 1.3, 6.6]);
      halo(1.4, 0xffc46b, 0.8, [-side * 6.7, 1.1, 6.8]);
      pool(7, 8, FIRE, 0.42, -side * 5.2, 6.5, 0.05);
      pool(4, 6, FIRE, 0.5, -side * 6.7, 6.5, 0.38);
    }

    if (i % 2 === 0) {
      add(new THREE.PlaneGeometry(3.8, 1.4), billboardMat, [-7.72, 4.4, -6], [0, Math.PI / 2, 0]);
    } else {
      // Named pieces are left out of the bake: the engine hides `overhead` as a segment passes the hero.
      const overhead = new THREE.Group();
      overhead.name = 'overhead';
      const beam = new THREE.Mesh(tint(new THREE.BoxGeometry(11.6, 0.26, 0.26), 0x2f3338), solidMat);
      beam.name = 'gantry-beam';
      beam.position.set(0, 11.1, -2);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.55), signMat);
      board.name = 'gantry-board';
      board.position.set(0, 11, -1.82);
      overhead.add(beam, board);
      seg.add(overhead);
      for (const px of [-5.6, 5.6]) box(0.32, 11.2, 0.32, 0x2f3338, [px, 5.6, -2]);
    }

    mergeStaticByMaterial(seg);
    segments.push(seg);
  }
  return segments;
}

/** A trivial index for a geometry without one, so it can be merged with geometries that have theirs. */
function indexed(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geometry.index) return geometry;
  const count = geometry.getAttribute('position').count;
  geometry.setIndex([...Array(count).keys()]);
  return geometry;
}
