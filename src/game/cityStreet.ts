/**
 * Builds a city's street from its spec: the sky at the end of it, the road, its edges, and what stands
 * beside it.
 *
 * Every piece is a direct child of its segment and shares one of a dozen materials, so
 * `mergeStaticByMaterial` bakes a segment down to one submission per material. That is what lets a street
 * carry trees, taxis, stalls and boats for fewer draw calls than the plain one it replaces.
 *
 * Lamps and fires are not lights. A real light per lamp would be paid for by every pixel of every body on
 * the screen, so a lamp is a bright bulb, a halo, and a pool painted on the road with additive blending.
 */

import * as THREE from 'three';
import type { CityId } from './cities';
import { CITY_LOOKS, type CityLook } from './cityLook';
import { STREETS, type Side, type StreetSpec, type TreeKind } from './cityStreetSpec';
import {
  blot, canvas2d, createBarrierSurface, createFacade, createFoliage, createGlow, createGrainNormal, createGround,
  createRoadSurface, createSea, createShopSigns, hash, toTexture,
} from './cityTextures';
import { createSignTexture, getCityVisualTheme } from './environment';
import { mergeStaticByMaterial } from './segmentMerge';

const HEADLIGHT = 0xfff0cf;
const TAIL = 0xff2a22;
const FIRE = 0xff6a1f;
const STEEL = 0x2f3338;
const GALVANISED = 0x9a9fa0;

type Vec3 = [number, number, number];

/** What wet ground, armour and glass reflect in this city. The caller owns the target it gets back. */
export function createCityEnvMap(renderer: THREE.WebGLRenderer, cityId: CityId): THREE.WebGLRenderTarget {
  const { reflection, key, dark } = CITY_LOOKS[cityId];
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  env.background = new THREE.Color(reflection.sky);
  const panel = (w: number, h: number, color: number, power: number, at: Vec3) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })
    );
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
  };
  const [sx, sy] = key.position;
  panel(7, 7, reflection.source, reflection.power, [sx, sy, -14]);
  for (const [x, z] of [[0, -26], [26, 0], [-26, 0]]) panel(60, 6, reflection.horizon, 1, [x, 1.5, z]);
  panel(80, 80, reflection.ground, 1, [0, -8, 0.01]);
  const lamps = STREETS[cityId].lamps;
  if (dark && lamps) {
    for (let i = 0; i < 4; i++) {
      panel(1.6, 1.2, lamps, 9, [-8, 6, -4 - i * 7]);
      panel(1.6, 1.2, lamps, 9, [8, 6, -8 - i * 7]);
    }
  }
  const target = pmrem.fromScene(env, 0.03);
  env.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  pmrem.dispose();
  return target;
}

/**
 * The far end of the road. A phone sees only the strip just above the horizon - rows 345 to 410 of this
 * picture, and the middle third of those - so the shape a city is known by is drawn there.
 */
export function createCitySky(cityId: CityId): THREE.Mesh {
  const [canvas, ctx] = canvas2d(512, 512);
  const { sky } = STREETS[cityId];
  const look = CITY_LOOKS[cityId];
  const HORIZON = 408;

  const grad = ctx.createLinearGradient(0, 0, 0, HORIZON);
  grad.addColorStop(0, sky.stops[0]);
  grad.addColorStop(0.55, sky.stops[1]);
  grad.addColorStop(0.84, sky.stops[2]);
  grad.addColorStop(1, sky.stops[3]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  if (look.dark) {
    for (let i = 0; i < 150; i++) {
      ctx.fillStyle = `rgba(214, 228, 255, ${(0.1 + hash(i, 3) * 0.5).toFixed(2)})`;
      ctx.fillRect(hash(i, 1) * 512, hash(i, 2) * 300, 1, 1);
    }
  }
  if (sky.sun) {
    blot(ctx, sky.sun.x, sky.sun.y, sky.sun.r * 7, sky.sun.rgb, look.dark ? 0.35 : 0.75);
    ctx.fillStyle = `rgb(${sky.sun.rgb})`;
    ctx.beginPath();
    ctx.arc(sky.sun.x, sky.sun.y, sky.sun.r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (sky.clouds) {
    for (let i = 0; i < 90; i++) {
      const y = 200 + hash(i, 12) * 190;
      ctx.save();
      ctx.translate(hash(i, 11) * 512, y);
      ctx.scale(3.4, 1);
      blot(ctx, 0, 0, 7 + hash(i, 13) * 15, sky.clouds, 0.26);
      ctx.restore();
    }
  }
  drawFar(ctx, sky.far, sky.farColor, sky.nearColor, HORIZON, look.dark);

  // The ground beyond the last segment, in the colour the fog has reached by then.
  const fog = `#${look.fogHex.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = fog;
  ctx.fillRect(0, HORIZON, 512, 512 - HORIZON);
  const haze = ctx.createLinearGradient(0, HORIZON - 34, 0, HORIZON);
  const rgb = cssRgb(look.fogHex);
  haze.addColorStop(0, `rgba(${rgb}, 0)`);
  haze.addColorStop(1, `rgba(${rgb}, 0.85)`);
  ctx.fillStyle = haze;
  ctx.fillRect(0, HORIZON - 34, 512, 34);

  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(115, 72),
    new THREE.MeshBasicMaterial({ map: toTexture(canvas, true), fog: false, depthWrite: false, toneMapped: look.dark })
  );
  backdrop.position.set(0, 21, -76);
  return backdrop;
}

function drawFar(ctx: CanvasRenderingContext2D, far: StreetSpec['sky']['far'], color: string, near: string, base: number, dark: boolean): void {
  const poly = (fill: string, points: [number, number][]) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.fill();
  };
  const ridge = (fill: string, height: number, wave: number, seed: number) => {
    const points: [number, number][] = [[0, base]];
    for (let x = 0; x <= 512; x += 8) {
      points.push([x, base - height * (0.55 + 0.45 * Math.sin(x / wave + seed)) - hash(x, seed) * 3]);
    }
    poly(fill, [...points, [512, base]]);
  };
  const towers = (fill: string, low: number, high: number, gap: number, seed: number) => {
    for (let x = 0, i = 0; x < 512; i++) {
      const w = 12 + hash(i, seed) * 20;
      const middle = Math.abs(x + w / 2 - 256) < gap;
      const h = middle ? low * (0.5 + hash(i, seed + 1) * 0.6) : low + hash(i, seed + 1) * (high - low);
      ctx.fillStyle = fill;
      ctx.fillRect(x, base - h, w, h);
      if (dark) {
        for (let wy = base - h + 4; wy < base - 6; wy += 7) {
          for (let wx = x + 2; wx < x + w - 4; wx += 5) {
            if (hash(wx, wy) < 0.12) {
              ctx.fillStyle = 'rgba(255, 196, 120, 0.75)';
              ctx.fillRect(wx, wy, 2, 2);
            }
          }
        }
      }
      x += w;
    }
  };

  if (far === 'pyramids') {
    towers(near, 6, 92, 92, 7);
    blot(ctx, 256, base, 120, '255, 150, 70', 0.4);
    // Floodlit, as Giza is after dark. In moonlight alone they were black shapes on a black sky.
    for (const [x, half, top] of [[212, 27, 30], [306, 25, 28], [258, 41, 47]]) {
      const gold = ctx.createLinearGradient(0, base - top, 0, base);
      gold.addColorStop(0, '#a8733a');
      gold.addColorStop(1, '#ffc56e');
      poly('#5a3c24', [[x - half, base], [x, base - top], [x + half, base]]);
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.moveTo(x - half, base);
      ctx.lineTo(x, base - top);
      ctx.lineTo(x + half * 0.3, base);
      ctx.fill();
      ctx.fillStyle = 'rgba(60, 34, 14, 0.2)';
      for (let y = 4; y < top; y += 3) ctx.fillRect(x - half * (1 - y / top), base - y, half * 2 * (1 - y / top), 1);
    }
  } else if (far === 'harbour' || far === 'sails') {
    ctx.fillStyle = color;
    ctx.fillRect(0, base - 22, 512, 22);
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(hash(i, 1) * 512, base - 21 + hash(i, 2) * 20, 5 + hash(i, 3) * 16, 1);
    }
    if (far === 'sails') {
      for (const [x, size] of [[214, 20], [262, 28], [304, 17]]) {
        poly('#6a4630', [[x - size * 0.55, base - 7], [x + size * 0.6, base - 8], [x + size * 0.4, base - 2], [x - size * 0.4, base - 2]]);
        poly('#fff4e0', [[x - size * 0.45, base - 11], [x + size * 0.1, base - 10 - size], [x + size * 0.5, base - 10]]);
      }
    } else {
      // The citadel at the harbour mouth, a ship coming in, and room between them for the sea.
      ctx.save();
      ctx.translate(-16, 0);
      poly('#a89468', [[176, base], [186, base - 9], [262, base - 9], [270, base]]);
      ctx.fillStyle = near;
      ctx.fillRect(194, base - 25, 58, 17);
      ctx.fillRect(210, base - 38, 27, 15);
      for (const x of [191, 249]) ctx.fillRect(x, base - 29, 7, 21);
      for (let x = 194; x < 252; x += 5) ctx.fillRect(x, base - 27, 3, 3);
      for (let x = 210; x < 237; x += 5) ctx.fillRect(x, base - 41, 3, 4);
      ctx.fillStyle = '#5a4a34';
      for (const [x, y] of [[203, 19], [214, 19], [232, 19], [243, 19], [217, 32], [228, 32]]) ctx.fillRect(x, base - y, 3, 5);
      ctx.translate(-8, 0);
      poly('#a8281c', [[282, base - 11], [346, base - 11], [340, base - 2], [288, base - 2]]);
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = ['#e0a02a', '#2a8a6a', '#f0ece0', '#3a6ab0'][i % 4];
        ctx.fillRect(288 + (i % 5) * 9, base - 17 - Math.floor(i / 5) * 6, 8, 5);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(335, base - 24, 8, 13);
      ctx.restore();
    }
  } else if (far === 'hills') {
    ridge(color, 58, 62, 1.2);
    ridge(near, 34, 38, 4);
  } else if (far === 'skyline') {
    towers(color, 26, 66, 0, 3);
    towers(near, 10, 74, 74, 9);
    if (dark) {
      for (const [x, lean] of [[120, 40], [380, -30]]) {
        poly('rgba(214, 226, 255, 0.16)', [[x, base], [x + lean - 26, 150], [x + lean + 26, 150]]);
      }
    }
  } else if (far === 'mesa') {
    for (const [x, w, h, fill] of [[40, 130, 60, color], [330, 170, 70, color], [150, 60, 34, near], [300, 60, 40, near]] as const) {
      poly(fill, [[x - 24, base], [x, base - h * 0.45], [x + 6, base - h], [x + w - 6, base - h], [x + w, base - h * 0.45], [x + w + 24, base]]);
    }
  } else if (far === 'mountain') {
    // Drawn large, then pressed to what fits between the road's edges and under the top of a phone.
    ctx.save();
    ctx.translate(256 * 0.42, base * 0.42);
    ctx.scale(0.58, 0.58);
    poly(color, [[90, base], [140, base - 34], [172, base - 58], [180, base - 60], [330, base - 62], [342, base - 56], [368, base - 28], [420, base]]);
    poly(color, [[366, base], [404, base - 40], [414, base - 42], [452, base]]);
    for (let i = 0; i < 34; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(40, 52, 70, 0.18)' : 'rgba(255, 246, 230, 0.13)';
      ctx.fillRect(168 + hash(i, 1) * 176, base - 58 + hash(i, 2) * 6, 2 + hash(i, 3) * 4, 16 + hash(i, 4) * 28);
    }
    // The cloud that lies on the flat top and spills over the edge.
    for (let i = 0; i < 40; i++) blot(ctx, 172 + hash(i, 5) * 172, base - 62 + hash(i, 6) * 7, 8 + hash(i, 7) * 8, '255, 255, 255', 0.42);
    ctx.restore();
    towers(near, 5, 16, 40, 5);
  } else if (far === 'cranes') {
    ctx.fillStyle = near;
    ctx.fillRect(0, base - 12, 512, 12);
    for (const [x, s] of [[176, 1], [236, 0.8], [318, 1.05], [90, 1], [420, 1]]) {
      ctx.fillStyle = color;
      ctx.fillRect(x, base - 50 * s, 4, 50 * s);
      ctx.fillRect(x + 16 * s, base - 50 * s, 4, 50 * s);
      ctx.fillRect(x - 26 * s, base - 46 * s, 62 * s, 4);
      poly(color, [[x, base - 46 * s], [x + 9 * s, base - 62 * s], [x + 18 * s, base - 46 * s]]);
    }
  } else if (far === 'refinery') {
    ridge(color, 14, 90, 2);
    for (let i = 0; i < 13; i++) {
      const x = 90 + i * 27 + hash(i, 1) * 10;
      const h = 22 + hash(i, 2) * 38;
      ctx.fillStyle = near;
      ctx.fillRect(x, base - h, 5 + hash(i, 3) * 13, h);
      if (i % 3 === 1) {
        blot(ctx, x + 4, base - h - 6, 28, '255, 140, 50', 0.8);
        blot(ctx, x + 4, base - h - 5, 8, '255, 236, 170', 1);
      }
    }
  } else {
    ridge(color, 9, 120, 0.6);
    ridge(near, 4, 40, 2);
  }
}

/** A colour as the "r, g, b" the canvas brushes take. */
const cssRgb = (hex: number) => `${(hex >> 16) & 255}, ${(hex >> 8) & 255}, ${hex & 255}`;

/** Gives a geometry one flat vertex colour, so pieces of different colours can share a material. */
function tint<T extends THREE.BufferGeometry>(geometry: T, hex: number, power = 1): T {
  const color = new THREE.Color(hex).multiplyScalar(power);
  const count = geometry.getAttribute('position').count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([color.r, color.g, color.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geometry;
}

/** A trivial index for a geometry without one, so it can be merged with geometries that have theirs. */
function indexed(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geometry.index) return geometry;
  geometry.setIndex([...Array(geometry.getAttribute('position').count).keys()]);
  return geometry;
}

/** A side view pulled across the width of a body, with its corners rounded off. */
function extrudeProfile(points: [number, number][], width: number, bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  geometry.translate(0, 0, -(width - bevel * 2) / 2);
  geometry.rotateY(-Math.PI / 2);
  return indexed(geometry);
}

const CAR_BODY: [number, number][] = [
  [-2.0, 0.32], [-2.05, 0.72], [-1.85, 0.9], [-1.0, 0.97], [1.15, 0.97], [2.0, 0.82], [2.08, 0.6], [2.0, 0.32],
];
const CAR_CABIN: [number, number][] = [[-1.45, 0.95], [-0.95, 1.42], [0.35, 1.46], [1.1, 0.95]];
const CAR_ROOF: [number, number][] = [[-0.92, 1.42], [-0.85, 1.48], [0.28, 1.51], [0.38, 1.45]];
const VAN_BODY: [number, number][] = [
  [-2.2, 0.35], [-2.25, 1.2], [-2.1, 1.98], [1.35, 2.02], [1.95, 1.3], [2.25, 1.05], [2.25, 0.35],
];
const HULL: [number, number][] = [[-1.9, 0.75], [-1.6, 0], [1.5, 0], [2.3, 0.95], [1.9, 0.8]];

const TREE_LEAF: Record<TreeKind, [number, number]> = {
  palm: [0x5f8a3a, 0x7fa04a],
  banana: [0x5a9a34, 0x86b444],
  broadleaf: [0x3f7036, 0x5f9048],
  jacaranda: [0x9a6ad4, 0xb890ea],
  acacia: [0x7a8a3c, 0x93984a],
  baobab: [0x8a9a5a, 0x7a8a4a],
};

interface Palette {
  road: THREE.Material;
  barrier: THREE.Material;
  facades: THREE.Material[];
  solid: THREE.Material;
  glass: THREE.Material;
  bulb: THREE.Material;
  glow: THREE.Material;
  lampGlow: THREE.Material;
  ground: THREE.Material;
  rock: THREE.Material;
  sea: THREE.Material;
  leaf: THREE.Material;
  signs: THREE.Material;
  gantry: THREE.Material;
  billboard: THREE.Material;
}

function createPalette(cityId: CityId, spec: StreetSpec, look: CityLook): Palette {
  const theme = getCityVisualTheme(cityId);
  const grain = createGrainNormal();
  const lit = look.dark ? 0x9a948a : 0xe8e4dc;
  return {
    road: new THREE.MeshStandardMaterial({
      ...createRoadSurface(spec.road),
      normalMap: grain,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: spec.road.roughness,
      metalness: 0.04,
    }),
    barrier: new THREE.MeshStandardMaterial({ map: createBarrierSurface(spec.barrier), roughness: 0.8, metalness: 0.05 }),
    facades: ([0, 1] as const).map((v) => {
      const { map, emissiveMap } = createFacade(spec.facade, v, look.dark);
      return new THREE.MeshStandardMaterial({
        map, vertexColors: true, roughness: 0.92,
        // 1.25, its original value. Raising this was the bug: the facades carry the same emissive map as
        // the lamp heads, so raising "the lamps" raised every building on the street, and the bloom's
        // largest deltas landed on the sky and the buildings instead of on the lights. The lamp heads now
        // have their own material (lampGlow) and are the only thing pushed above the threshold.
        ...(emissiveMap ? { emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.25 } : {}),
      });
    }),
    // Everything solid that needs no picture: pavement, poles, balconies, bodywork, tyres, trunks.
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.08, side: THREE.DoubleSide }),
    glass: new THREE.MeshStandardMaterial({ color: look.dark ? 0x0a0d12 : 0x1c262d, roughness: 0.14, metalness: 0.8 }),
    bulb: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glow: new THREE.MeshBasicMaterial({
      map: createGlow(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide,
    }),
    // The lamp heads get their own glow material, six times the linear value of the pools they used to
    // share. Not for looks: the facades carry the same emissive map as the lamp heads, so raising "the
    // lamps" raised every building on the street and the largest bright surface in the frame was the
    // thing that had just been made brighter. A threshold can only separate the lights from the world if
    // the lights are their own material and sit well above it.
    lampGlow: new THREE.MeshBasicMaterial({
      map: createGlow(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, color: new THREE.Color(1, 1, 1).multiplyScalar(6),
    }),
    ground: new THREE.MeshStandardMaterial({ map: createGround(spec.ground), roughness: 1 }),
    rock: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }),
    sea: new THREE.MeshStandardMaterial({
      map: cityId === 'alexandria' ? createSea('#1660a0', '#6ab0dc') : createSea('#1f8a9c', '#7ad0d0'),
      roughness: 0.28, metalness: 0.1,
    }),
    leaf: new THREE.MeshStandardMaterial({ map: createFoliage(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 }),
    signs: new THREE.MeshBasicMaterial({ map: createShopSigns(spec), color: lit }),
    gantry: new THREE.MeshBasicMaterial({
      map: createSignTexture(theme?.gantryTitle ?? '', theme?.gantrySubtitle ?? '', theme?.gantryBg ?? '#1c1917', theme?.gantryAccent ?? '#fbbf24'),
      color: lit,
    }),
    billboard: new THREE.MeshBasicMaterial({
      map: createSignTexture(theme?.billboardTitle ?? '', theme?.billboardSub ?? '', '#111827', '#f59e0b'),
      color: look.dark ? 0xc9c2b4 : 0xffffff,
    }),
  };
}

/** The pieces a street is put together from, each added straight to one segment. */
class SegmentKit {
  constructor(private seg: THREE.Group, private mat: Palette, private seed: number) {}

  rnd(k: number): number {
    return hash(this.seed * 17 + k, this.seed + 3);
  }

  add(geometry: THREE.BufferGeometry, material: THREE.Material, at: Vec3 = [0, 0, 0], turn: Vec3 = [0, 0, 0]): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...at);
    mesh.rotation.set(...turn);
    this.seg.add(mesh);
    return mesh;
  }

  box(w: number, h: number, d: number, hex: number, at: Vec3, turn?: Vec3): void {
    this.add(tint(new THREE.BoxGeometry(w, h, d), hex), this.mat.solid, at, turn);
  }

  rod(top: number, bottom: number, h: number, hex: number, at: Vec3, turn?: Vec3, sides = 7): void {
    this.add(tint(new THREE.CylinderGeometry(top, bottom, h, sides), hex), this.mat.solid, at, turn);
  }

  /** A pool of light lying on the ground. */
  pool(w: number, d: number, hex: number, power: number, x: number, z: number, y = 0.03, mat = this.mat.glow): void {
    this.add(tint(new THREE.PlaneGeometry(w, d), hex, power), mat, [x, y, z], [-Math.PI / 2, 0, 0]);
  }

  /** A halo standing up, tipped to face a camera that looks down the road from above. */
  halo(size: number, hex: number, power: number, at: Vec3, mat = this.mat.glow): void {
    this.add(tint(new THREE.PlaneGeometry(size, size), hex, power), mat, at, [-0.4, 0, 0]);
  }

  /** One of the four shop signs, hung out over the pavement so it faces the camera. */
  sign(index: number, w: number, h: number, at: Vec3, turn?: Vec3): void {
    const geometry = new THREE.PlaneGeometry(w, h);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, (3 - (index % 4) + uv.getY(i)) / 4);
    this.add(geometry, this.mat.signs, at, turn);
  }

  /** One card of leaves: a cluster, or a frond that grows along its own x. Lit as if it faced the sky. */
  private card(kind: 'cluster' | 'frond', w: number, h: number, hex: number, matrix: THREE.Matrix4): void {
    const geometry = new THREE.PlaneGeometry(w, h, kind === 'frond' ? 3 : 1, 1);
    const uv = geometry.getAttribute('uv');
    const pos = geometry.getAttribute('position');
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      uv.setX(i, kind === 'frond' ? 0.51 + u * 0.48 : u * 0.5);
      if (kind === 'frond') {
        pos.setX(i, u * w);
        pos.setZ(i, u * 0.5 - u * u * w * 0.5);
      }
    }
    geometry.applyMatrix4(matrix);
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(normal, i).multiplyScalar(0.35).add(new THREE.Vector3(0, 0.9, 0.15)).normalize();
      normal.setXYZ(i, v.x, v.y, v.z);
    }
    this.add(tint(geometry, hex), this.mat.leaf);
  }

  private crown(cx: number, cy: number, cz: number, rx: number, ry: number, cards: number, colors: [number, number]): void {
    for (let k = 0; k < cards; k++) {
      const a = this.rnd(k + cx * 7 + cz) * Math.PI * 2;
      const d = Math.sqrt(this.rnd(k + 60 + cz));
      const size = rx * (0.75 + this.rnd(k + 90) * 0.5);
      const matrix = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(-Math.PI / 2 + (this.rnd(k + 20) - 0.5) * 1.5, 0, a))
        .setPosition(cx + Math.cos(a) * d * rx * 0.7, cy + (this.rnd(k + 40) - 0.35) * ry, cz + Math.sin(a) * d * rx * 0.7);
      this.card('cluster', size, size, colors[k % 2], matrix);
    }
  }

  private fronds(x: number, y: number, z: number, count: number, len: number, width: number, colors: [number, number]): void {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + this.rnd(k) * 0.4;
      const matrix = new THREE.Matrix4()
        .makeRotationY(a)
        .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
        .setPosition(x, y, z);
      this.card('frond', len * (0.85 + this.rnd(k + 9) * 0.3), width, colors[k % 2], matrix);
    }
  }

  tree(kind: TreeKind, x: number, z: number, scale = 1): void {
    const leaf = TREE_LEAF[kind];
    if (kind === 'palm') {
      const lean = (this.rnd(z + 5) - 0.5) * 0.16;
      const h = 4.6 * scale;
      for (let k = 0; k < 4; k++) {
        this.rod(0.13 - k * 0.012, 0.17 - k * 0.012, h / 4 + 0.05, k % 2 ? 0x8a745a : 0x776149, [x + lean * k * k * 0.5, (k + 0.5) * (h / 4), z], [0, 0, -lean * k * 0.4]);
      }
      this.fronds(x + lean * 5, h, z, 10, 2.5 * scale, 0.95, leaf);
      return;
    }
    if (kind === 'banana') {
      this.rod(0.09, 0.14, 1.5 * scale, 0x8a8a4a, [x, 0.75 * scale, z]);
      this.fronds(x, 1.45 * scale, z, 7, 1.9 * scale, 1.15, leaf);
      return;
    }
    if (kind === 'baobab') {
      const h = 3.6 * scale;
      this.rod(0.5, 0.85, h, 0x9a8474, [x, h / 2, z], undefined, 9);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        this.rod(0.06, 0.2, 1.7, 0x8f7a6a, [x + Math.cos(a) * 0.75, h + 0.45, z + Math.sin(a) * 0.75], [Math.sin(a) * 0.95, 0, -Math.cos(a) * 0.95], 5);
        this.crown(x + Math.cos(a) * 1.45, h + 1, z + Math.sin(a) * 1.45, 0.7, 0.4, 3, leaf);
      }
      return;
    }
    const flat = kind === 'acacia';
    const h = (flat ? 3.3 : 2.8) * scale;
    const bark = flat ? 0x6b5a44 : 0x574536;
    this.rod(0.1, 0.17, h, bark, [x, h / 2, z]);
    for (const dir of [-1, 1]) this.rod(0.05, 0.09, 1.5, bark, [x + dir * 0.45, h + 0.1, z + dir * 0.2], [0, 0, -dir * 0.8], 5);
    this.crown(x, h + (flat ? 0.6 : 0.9), z, (flat ? 2.1 : 1.7) * scale, flat ? 0.45 : 1.5, flat ? 15 : 22, leaf);
  }

  bush(x: number, z: number, size: number, colors: [number, number]): void {
    this.crown(x, size * 0.35, z, size, size * 0.5, 5, colors);
  }

  rock(x: number, z: number, size: number, hex: number): void {
    const geometry = new THREE.IcosahedronGeometry(size, 1);
    const pos = geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      // Noise from where the corner is, so faces that share a corner still meet.
      const [px, py, pz] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      const s = 0.72 + hash(Math.round(px * 40) + Math.round(py * 40) * 3, Math.round(pz * 40) + this.seed) * 0.5;
      pos.setXYZ(i, px * s, py * s * 0.7, pz * s);
    }
    this.add(indexed(tint(geometry, hex)), this.mat.rock, [x, size * 0.2, z]);
  }

  private placed(at: Vec3, yaw: number) {
    const place = new THREE.Matrix4().makeRotationY(yaw).setPosition(...at);
    return {
      solid: (geometry: THREE.BufferGeometry, hex: number) => this.add(tint(geometry, hex).applyMatrix4(place), this.mat.solid),
      part: (geometry: THREE.BufferGeometry, material: THREE.Material) => this.add(geometry.applyMatrix4(place), material),
    };
  }

  private wheels(solid: (g: THREE.BufferGeometry, hex: number) => void, half: number, front: number, back: number): void {
    for (const wx of [-half, half]) {
      for (const wz of [back, front]) {
        solid(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 12).rotateZ(Math.PI / 2).translate(wx, 0.33, wz), 0x18191b);
      }
    }
  }

  private lights(part: (g: THREE.BufferGeometry, m: THREE.Material) => void, front: number, back: number, power: number): void {
    for (const lx of [-0.6, 0.6]) {
      part(tint(new THREE.BoxGeometry(0.36, 0.14, 0.08).translate(lx, 0.68, front), HEADLIGHT, power), this.mat.bulb);
      part(tint(new THREE.BoxGeometry(0.36, 0.13, 0.08).translate(lx, 0.74, back), TAIL, power * 0.85), this.mat.bulb);
    }
  }

  car(at: Vec3, yaw: number, paint: number, burnt: boolean, dark: boolean): void {
    const { solid, part } = this.placed(at, yaw);
    solid(extrudeProfile(CAR_BODY, 1.78, 0.09), paint);
    solid(extrudeProfile(CAR_ROOF, 1.4, 0.04), paint);
    if (burnt) solid(extrudeProfile(CAR_CABIN, 1.36, 0.04), 0x080808);
    else part(extrudeProfile(CAR_CABIN, 1.46, 0.05), this.mat.glass);
    this.wheels(solid, 0.82, 1.28, -1.25);
    if (!burnt) this.lights(part, 2.1, -2.06, dark ? 1.5 : 0.75);
  }

  /** A minibus taxi with a loaded roof, which is the side of it this camera sees. */
  minibus(at: Vec3, yaw: number, [paint, stripe]: [number, number], dark: boolean): void {
    const { solid, part } = this.placed(at, yaw);
    solid(extrudeProfile(VAN_BODY, 1.82, 0.09), paint);
    solid(new THREE.BoxGeometry(1.86, 0.2, 4.1).translate(0, 0.92, -0.1), stripe);
    part(new THREE.BoxGeometry(1.85, 0.5, 3.1).translate(0, 1.5, -0.45), this.mat.glass);
    part(new THREE.BoxGeometry(1.5, 0.78, 0.06).rotateX(-0.68).translate(0, 1.66, 1.74), this.mat.glass);
    part(new THREE.BoxGeometry(1.45, 0.5, 0.06).translate(0, 1.5, -2.27), this.mat.glass);
    for (const rx of [-0.62, 0.62]) solid(new THREE.BoxGeometry(0.05, 0.05, 2.7).translate(rx, 2.18, -0.5), STEEL);
    const loads: [number, number, number, number, number][] = [
      [0.8, 0.42, 0.9, -1.3, 0x7a4a2a], [0.95, 0.3, 0.7, -0.4, 0x3a5a7a], [0.6, 0.5, 0.6, 0.3, 0xa89468],
    ];
    for (const [w, h, d, z, hex] of loads) solid(new THREE.BoxGeometry(w, h, d).translate((z % 0.5) * 0.4, 2.16 + h / 2, z), hex);
    this.wheels(solid, 0.84, 1.4, -1.4);
    this.lights(part, 2.32, -2.3, dark ? 1.5 : 0.75);
  }

  kiosk(side: number, z: number, hex: number, sign: number, dark: boolean): void {
    const x = side * 6.95;
    this.box(1.5, 1.05, 1.9, hex, [x, 0.85, z]);
    this.box(1.45, 1.1, 1.85, dark ? 0x3a2a1a : 0x4a4038, [x, 1.9, z]);
    this.box(1.9, 0.09, 2.3, hex, [x - side * 0.12, 2.5, z], [0, 0, side * 0.1]);
    for (let k = 0; k < 4; k++) this.box(1.92, 0.1, 0.26, 0xf0ead8, [x - side * 0.12, 2.505, z - 0.85 + k * 0.56], [0, 0, side * 0.1]);
    // Stock on the counter, and crates out in front.
    for (let k = 0; k < 6; k++) this.box(0.2, 0.26, 0.2, [0xe0a020, 0xc43a2a, 0x3a9a4a][k % 3], [x - side * 0.68, 1.5, z - 0.75 + k * 0.3]);
    for (let k = 0; k < 2; k++) this.box(0.5, 0.36, 0.62, [0x3a6ab0, 0xb03a2a][k], [x - side * 0.4, 0.53, z + 1.35 + k * 0.7]);
    this.sign(sign, 1.5, 0.42, [x, 2.86, z + 0.9], [-0.2, 0, 0]);
    if (dark) {
      this.add(tint(new THREE.BoxGeometry(0.08, 0.1, 1.5), 0xfff0c8, 1.6), this.mat.bulb, [x - side * 0.76, 2.3, z]);
      this.pool(3.6, 4.4, 0xffc070, 0.55, side * 5.4, z, 0.37);
      this.pool(3.4, 4, 0xffc070, 0.24, side * 4, z);
    }
  }

  boat(x: number, z: number, yaw: number, hull: number, trim: number): void {
    const { solid } = this.placed([x, -0.62, z], yaw);
    solid(extrudeProfile(HULL, 1.25, 0.1), hull);
    solid(new THREE.BoxGeometry(1.2, 0.1, 3.4).translate(0, 0.84, 0), trim);
    solid(new THREE.BoxGeometry(0.8, 0.7, 1).translate(0, 1.2, -0.8), 0xf0ece0);
    solid(new THREE.CylinderGeometry(0.03, 0.04, 2.6, 5).translate(0, 2, 0.4), 0x6b5a44);
  }
}

/** Fills one side of one segment, from the verge outward. */
function buildSide(kit: SegmentKit, mat: Palette, spec: StreetSpec, kind: Side, side: number, i: number, segLen: number): void {
  const s = i * 10 + (side > 0 ? 5 : 0);
  if (kind === 'sea') {
    kit.box(1.05, 0.4, segLen, spec.verge, [side * 5.85, 0.2, 0]);
    kit.box(0.3, 1.6, segLen, 0x8a8478, [side * 6.45, -0.5, 0]);
    kit.add(new THREE.PlaneGeometry(40, segLen, 1, 1), mat.sea, [side * 26.4, -0.55, 0], [-Math.PI / 2, 0, 0]);
    // Rocks at the foot of the wall, and foam along them.
    for (let k = 0; k < 9; k++) kit.rock(side * (6.75 + kit.rnd(k + s) * 0.5), -11 + k * 2.7, 0.34 + kit.rnd(k + 30) * 0.2, 0x7d776c);
    kit.box(0.5, 0.02, segLen, 0xeef6f6, [side * 7.3, -0.52, 0]);
    // Moored nose to the wall, painted the way harbour boats are.
    const hulls = [0x1f6ab0, 0xc8341c, 0x1f8a5a, 0xf0b81c, 0xf0ece0, 0x1f9ab0];
    for (let k = 0; k < 4; k++) {
      kit.boat(side * (8.9 + kit.rnd(k + s) * 0.9), -9 + k * 6, side * (1.2 + kit.rnd(k + 40) * 0.6), hulls[(i * 2 + k) % 6], hulls[(i + k * 2 + 3) % 6]);
    }
    return;
  }

  kit.box(3.4, 0.35, segLen, spec.verge, [side * 7, 0.175, 0]);

  if (kind === 'blocks') {
    for (let b = 0; b < 2; b++) {
      const [low, high] = spec.facade.floors;
      const height = low + hash(s, b + 1) * (high - low);
      const depth = segLen * 0.46;
      const z = (b === 0 ? -1 : 1) * segLen * 0.25;
      const n = i * 2 + b + (side > 0 ? 1 : 0);
      const wall = new THREE.Color(spec.facade.colors[n % spec.facade.colors.length]);
      const block = new THREE.BoxGeometry(5.6, height, depth);
      // Windows keep their size: a low house shows fewer floors rather than squashed ones.
      const uv = block.getAttribute('uv');
      const share = Math.min(1, height / 15);
      for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * share);
      kit.add(tint(block, wall.getHex()), mat.facades[n % 2], [side * 10.6, height / 2, z]);
      kit.box(5.9, 0.35, depth + 0.25, wall.clone().multiplyScalar(0.72).getHex(), [side * 10.6, height + 0.12, z]);
      for (let k = 0; k < 6; k++) {
        const y = 3.1 + Math.floor(hash(s + k, b + 20) * Math.max(1, (height - 4) / 1.7)) * 1.7;
        const at = z + (hash(s + k, b + 30) - 0.5) * (depth - 2);
        if (y > height - 0.8) continue;
        if (k < 3) {
          kit.box(0.9, 0.12, 2.1, 0x7a736a, [side * 7.4, y, at]);
          kit.box(0.06, 0.62, 2.1, STEEL, [side * 6.98, y + 0.36, at]);
        } else if (k === 3) {
          // Washing on a line: the smallest sign that people lived here.
          for (let c = 0; c < 4; c++) kit.box(0.03, 0.55, 0.36, [0xe8e4da, 0x3a6a9a, 0xb84a3a, 0xd8b04a][c], [side * 7.1, y - 0.1, at - 0.8 + c * 0.5]);
        } else {
          kit.box(0.42, 0.5, 0.8, 0xa3a29c, [side * 7.62, y + 0.5, at]);
        }
      }
      kit.box(1.3, 0.08, depth - 1.5, new THREE.Color(spec.signColors[n % 2]).getHex(), [side * 7.25, 2.55, z], [0, 0, side * 0.28]);
      kit.sign(n, 1.7, 0.62, [side * 6.75, 3.35, z + depth * 0.3]);
      kit.sign(n + 2, 1.5, 0.55, [side * 6.65, 4.4, z - depth * 0.28]);
    }
    return;
  }

  // A hillside rises from the road; a plain lies flat.
  const slope = spec.sky.far === 'hills' ? 0.3 : 0;
  const width = 32;
  kit.add(
    new THREE.PlaneGeometry(width, segLen),
    mat.ground,
    [side * (8.6 + (width / 2) * Math.cos(slope)), 0.3 + (width / 2) * Math.sin(slope), 0],
    [-Math.PI / 2, side * -slope, 0]
  );

  if (kind === 'canyon') {
    const [cols, rows] = [14, 7];
    const wall = new THREE.PlaneGeometry(segLen, 11, cols, rows);
    const pos = wall.getAttribute('position');
    const color = new Float32Array(pos.count * 3);
    const strata = [0x8a3f28, 0xb8623c, 0xa04e30, 0xd08a58, 0x94482e, 0xc07044, 0x7a3624, 0xb8663e];
    for (let k = 0; k < pos.count; k++) {
      const col = k % (cols + 1);
      const row = Math.floor(k / (cols + 1));
      // The last column repeats the first, so the rock runs on into the next segment.
      const jut = hash(col % cols, row + (side > 0 ? 40 : 0)) * 1.5 + Math.sin(((col % cols) / cols) * Math.PI * 4) * 0.6;
      pos.setZ(k, jut + row * 0.55);
      const c = new THREE.Color(strata[row]).multiplyScalar(0.9 + hash(col % cols, row + 7) * 0.25);
      color.set([c.r, c.g, c.b], k * 3);
    }
    wall.setAttribute('color', new THREE.BufferAttribute(color, 3));
    kit.add(wall, mat.rock, [side * 11.6, 5.4, 0], [0, -side * (Math.PI / 2), 0]);
    for (let k = 0; k < 8; k++) kit.rock(side * (6.1 + kit.rnd(k + s) * 1.7), -11 + k * 2.9, 0.3 + kit.rnd(k + 20) * 0.65, strata[k % 8]);
    for (let k = 0; k < 4; k++) kit.bush(side * (5.9 + kit.rnd(k + s + 50)), -9 + k * 6, 0.45, [0x8a8a4a, 0x6f7440]);
    return;
  }

  if (kind === 'port') {
    const paints = [0xb83a2a, 0x2a6a9a, 0xe0a02a, 0x3a8a5a, 0xd8d4c8, 0xc4601c];
    for (let row = 0; row < 3; row++) {
      const z = -8 + row * 8;
      const stack = 1 + Math.floor(kit.rnd(row + s) * 3);
      for (let y = 0; y < stack; y++) {
        const paint = paints[(row + y * 2 + i * 3) % paints.length];
        kit.box(2.4, 2.3, 6.1, paint, [side * 8.2, 1.5 + y * 2.36, z]);
        const shade = new THREE.Color(paint).multiplyScalar(0.72).getHex();
        for (let r = 0; r < 14; r++) kit.box(0.07, 2.1, 0.16, shade, [side * 6.98, 1.5 + y * 2.36, z - 2.75 + r * 0.42]);
        for (const dz of [-3.02, 3.02]) kit.box(2.46, 0.14, 0.12, shade, [side * 8.2, 2.6 + y * 2.36, z + dz]);
      }
    }
    return;
  }

  if (kind === 'refinery') {
    for (const [z, r, h] of [[-6, 2.5, 5.4], [5.5, 2.1, 7]]) {
      kit.rod(r, r, h, 0x9a9184, [side * 10.6, h / 2, z], undefined, 18);
      kit.rod(r * 0.2, r * 1.02, 0.6, 0x7d756a, [side * 10.6, h + 0.3, z], undefined, 18);
      for (let k = 1; k < 4; k++) kit.rod(r + 0.05, r + 0.05, 0.12, 0x6a5a4a, [side * 10.6, (h * k) / 4, z], undefined, 18);
      kit.box(0.1, h, 0.5, 0xc49a24, [side * (10.6 - r - 0.1), h / 2, z]);
    }
    const pipes: [number, number, number, number][] = [[6.3, 1.2, 0.2, 0x8a8478], [6.8, 1.2, 0.15, 0xa8541c], [6.55, 1.75, 0.17, 0x6f7a78]];
    for (const [x, y, r, hex] of pipes) kit.rod(r, r, segLen, hex, [side * x, y, 0], [Math.PI / 2, 0, 0], 8);
    for (let k = 0; k < 4; k++) {
      kit.box(1.1, 0.1, 0.14, STEEL, [side * 6.55, 0.98, -9 + k * 6]);
      for (const dx of [-0.45, 0.45]) kit.box(0.1, 1, 0.12, STEEL, [side * 6.55 + dx, 0.5, -9 + k * 6]);
    }
    if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
      kit.rod(0.13, 0.18, 7.5, 0x5a4a3c, [side * 8, 3.75, 0]);
      kit.halo(4.6, FIRE, 0.85, [side * 8, 8, 0.1]);
      kit.halo(1.9, 0xffd080, 1, [side * 8, 7.8, 0.2]);
      kit.pool(10, 13, FIRE, 0.42, side * 4.2, 0);
      kit.pool(5, 9, FIRE, 0.5, side * 7, 0, 0.37);
    }
    return;
  }

  // Open ground, with the scrub, stones and mounds of the place.
  const leaf = TREE_LEAF[spec.trees?.kind === 'jacaranda' ? 'broadleaf' : spec.trees?.kind ?? 'acacia'];
  const soil = new THREE.Color(spec.ground).multiplyScalar(0.8).getHex();
  const sparse = spec.sky.far === 'plain';
  for (let k = 0; k < (sparse ? 4 : 9); k++) {
    kit.bush(side * (5.8 + kit.rnd(k + s) * 3.4), -11 + k * (sparse ? 6 : 2.7), 0.45 + kit.rnd(k + s + 20) * 0.5, sparse ? [0xa89a5a, 0x8f8a4c] : leaf);
  }
  for (let k = 0; k < (sparse ? 6 : 2); k++) kit.rock(side * (5.8 + kit.rnd(k + s + 70) * 3), -10 + k * 4, 0.2 + kit.rnd(k + 80) * 0.45, soil);
}

/** The street, in the shape the engine expects: four segments, each with an optional `overhead` piece. */
export function buildCitySegments(segLen: number, cityId: CityId): THREE.Group[] {
  const spec = STREETS[cityId];
  const { dark } = CITY_LOOKS[cityId];
  const pole = dark ? STEEL : GALVANISED;
  const mat = createPalette(cityId, spec, CITY_LOOKS[cityId]);
  const used = new Set<THREE.Material>();

  const segments: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.position.z = 12 - i * segLen;
    const kit = new SegmentKit(seg, mat, i + 1);
    const sideOf = (side: number): Side => (side < 0 ? spec.left : spec.right);
    /** Whether there is a pavement to park a car or stand a stall on. */
    const roomy = (side: number) => sideOf(side) !== 'sea' && sideOf(side) !== 'refinery';

    const road = kit.add(new THREE.PlaneGeometry(10.6, segLen), mat.road, [0, 0, 0], [-Math.PI / 2, 0, 0]);
    road.receiveShadow = true;

    for (const side of [-1, 1]) {
      if (spec.barrier.style === 'rail') {
        kit.add(new THREE.BoxGeometry(0.1, 0.34, segLen), mat.barrier, [side * 5.05, 0.66, 0]);
        for (let k = 0; k < 8; k++) kit.box(0.14, 0.8, 0.14, 0x6f6a62, [side * 5.14, 0.4, -10.5 + k * 3]);
        kit.box(0.5, 0.06, segLen, spec.verge, [side * 5.2, 0.03, 0]);
      } else {
        const [w, h] = { jersey: [0.62, 0.92], stone: [0.55, 0.74], kerb: [0.42, 0.3] }[spec.barrier.style];
        const wall = kit.add(new THREE.BoxGeometry(w, h, segLen), mat.barrier, [side * 5.05, h / 2, 0]);
        wall.receiveShadow = true;
      }
      buildSide(kit, mat, spec, sideOf(side), side, i, segLen);

      // Lamps are staggered, and where it is dark some are dead, so the road goes from light to dark.
      const lampZ = side < 0 ? -6 : 6;
      if (spec.road.surface === 'dirt') {
        if (side < 0) {
          kit.rod(0.09, 0.13, 6.4, 0x6b5640, [side * 6.2, 3.2, lampZ]);
          kit.box(1.5, 0.12, 0.12, 0x6b5640, [side * 6.2, 5.9, lampZ]);
        }
      } else if (sideOf(side) !== 'canyon') {
        kit.rod(0.08, 0.12, 6.2, pole, [side * 5.65, 3.1, lampZ]);
        kit.box(1.7, 0.1, 0.1, pole, [side * 4.9, 6.15, lampZ]);
        kit.box(0.62, 0.14, 0.32, pole, [side * 4.2, 6.14, lampZ]);
        const lit = spec.lamps !== null && !((i === 1 && side > 0) || (i === 2 && side < 0));
        if (dark && lit) {
          const hex = spec.lamps!;
          kit.add(tint(new THREE.BoxGeometry(0.5, 0.06, 0.24), hex, 1.6), mat.bulb, [side * 4.2, 6.05, lampZ]);
          kit.halo(2.6, hex, 0.75, [side * 4.2, 6.0, lampZ + 0.1], this.mat.lampGlow);
          kit.pool(9, 12, hex, 0.56, side * 2.9, lampZ, 0.03, this.mat.lampGlow);
          // The long smear a lamp leaves on a wet road, on the side facing the camera.
          if (spec.road.pools > 3) kit.pool(1.3, 10, hex, 0.5, side * 3.6, lampZ + 4, 0.04, this.mat.lampGlow);
          kit.pool(5, 8, hex, 0.7, side * 6.6, lampZ, 0.37, this.mat.lampGlow);
        }
      }

      if (spec.trees && sideOf(side) !== 'port') {
        const { kind, perSide } = spec.trees;
        for (let k = 0; k < perSide; k++) {
          const z = ((k + 0.5) / perSide - 0.5) * segLen + (side > 0 ? 3.2 : -1.6) * (perSide > 2 ? 0.6 : 1);
          const far = kind === 'baobab' || kind === 'acacia' ? 1.6 : 0;
          const x = sideOf(side) === 'sea' ? 5.95 : 6.15 + far + kit.rnd(k + side + 4) * 0.5;
          kit.tree(kind, side * x, z, 0.88 + kit.rnd(k + side * 3 + 11) * 0.3);
        }
      }
    }

    // Traffic that never got out: one saloon a segment, a taxi on every other one, and a burnt shell.
    const first = i % 2 === 0 ? -1 : 1;
    const side = roomy(first) ? first : roomy(-first) ? -first : 0;
    const z = i % 2 === 0 ? 3.5 : -4;
    // Odd segments face the player, so their headlights spill towards him; even ones show tail lights.
    const facing = i % 2 === 1;
    if (side) {
      const at: Vec3 = [side * 6.75, 0.35, z];
      const yaw = (facing ? 0 : Math.PI) + side * 0.16;
      if (spec.minibus && i % 2 === 0) kit.minibus(at, yaw, spec.minibus, dark);
      else kit.car(at, yaw, spec.cars[i], false, dark);
      if (dark && facing) {
        kit.halo(1.5, HEADLIGHT, 0.5, [side * 6.6, 1.05, z + 2.4]);
        kit.pool(3.6, 8, HEADLIGHT, 0.42, side * 6.4, z + 5.4, 0.38);
        kit.pool(4.6, 9, HEADLIGHT, 0.2, side * 3.6, z + 6);
      } else if (dark) {
        kit.halo(1.9, TAIL, 0.75, [side * 6.75, 1.1, z + 2.4]);
        kit.pool(4.4, 5, TAIL, 0.34, side * 6.2, z + 3.2, 0.38);
        kit.pool(3.4, 5, TAIL, 0.2, side * 3.8, z + 3.2);
      }
      if (i === 1 || i === 3) {
        const other = roomy(-side) ? -side : side;
        const wreckZ = other === side ? 7.5 : 6;
        kit.car([other * 6.75, 0.23, wreckZ], -other * 0.5, 0x1f1b18, true, dark);
        if (spec.fires) {
          kit.halo(3.2, FIRE, 0.7, [other * 6.7, 1.3, wreckZ + 0.6]);
          kit.halo(1.4, 0xffc46b, 0.8, [other * 6.7, 1.1, wreckZ + 0.8]);
          kit.pool(7, 8, FIRE, 0.42, other * 5.2, wreckZ + 0.5, 0.05);
          kit.pool(4, 6, FIRE, 0.5, other * 6.7, wreckZ + 0.5, 0.38);
        }
      }
      if (spec.kiosk !== null && i % 2 === 0) kit.kiosk(roomy(-side) ? -side : side, roomy(-side) ? -2 : -5, spec.kiosk, i / 2, dark);
    }

    if (i % 2 === 0) {
      if (spec.left === 'blocks') kit.add(new THREE.PlaneGeometry(3.8, 1.4), mat.billboard, [-7.72, 4.4, -6], [0, Math.PI / 2, 0]);
    } else {
      // Named pieces are left out of the bake: the engine hides `overhead` as a segment passes the hero.
      const overhead = new THREE.Group();
      overhead.name = 'overhead';
      const beam = new THREE.Mesh(tint(new THREE.BoxGeometry(11.6, 0.26, 0.26), pole), mat.solid);
      beam.name = 'gantry-beam';
      beam.position.set(0, 11.1, -2);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.55), mat.gantry);
      board.name = 'gantry-board';
      board.position.set(0, 11, -1.82);
      overhead.add(beam, board);
      seg.add(overhead);
      for (const px of [-5.6, 5.6]) kit.box(0.32, 11.2, 0.32, pole, [px, 5.6, -2]);
    }

    mergeStaticByMaterial(seg);
    seg.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) used.add((node as THREE.Mesh).material as THREE.Material);
    });
    segments.push(seg);
  }
  releaseUnused(mat, used);
  return segments;
}

/** The scene disposes what it holds; a material no piece of this street used would be held by nobody. */
function releaseUnused(mat: Palette, used: Set<THREE.Material>): void {
  for (const material of Object.values(mat).flat() as THREE.MeshStandardMaterial[]) {
    if (used.has(material)) continue;
    material.map?.dispose();
    material.emissiveMap?.dispose();
    material.dispose();
  }
}
