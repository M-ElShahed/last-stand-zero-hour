import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The gate: a military checkpoint gantry carrying a road message sign.
 *
 * The sign hangs above head height and the span under it is open, so what walks behind a gate is in
 * plain sight; only a thin sheet of light between the posts says where the gate is and which way it
 * leans.
 */

export const GATE_HEIGHT = 3.15;
export const GATE_SIGN = { width: 3.02, height: 1.42, y: 2.36, canvasWidth: 384, canvasHeight: 180 } as const;

export interface GateModel {
  panelMesh: THREE.Mesh;
  topGlowMat: THREE.MeshBasicMaterial;
  texture: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

const STEEL = 0x4a5058;
const DARK = 0x23272c;
const YELLOW = 0xd9a514;
const CONCRETE = 0x8b8a84;

function painted(geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number, tilt = 0): THREE.BufferGeometry {
  geometry.rotateZ(tilt);
  geometry.translate(x, y, z);
  const c = new THREE.Color(color);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** The whole frame as one mesh, so a pair of gates costs the phone very little. */
function frameGeometry(width: number): THREE.BufferGeometry {
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z = 0, tilt = 0) =>
    painted(new THREE.BoxGeometry(w, h, d), color, x, y, z, tilt);
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * width * 0.5;
    // A concrete foot with hazard paint, then a lattice post.
    parts.push(box(0.34, 0.16, 0.5, CONCRETE, x, 0.08));
    for (let i = 0; i < 4; i++) parts.push(box(0.27, 0.13, 0.3, i % 2 ? DARK : YELLOW, x, 0.225 + i * 0.13));
    for (const corner of [-1, 1]) parts.push(box(0.05, GATE_HEIGHT - 0.68, 0.05, STEEL, x + corner * 0.075, (GATE_HEIGHT + 0.68) / 2, 0.06));
    for (let i = 0; i < 6; i++) parts.push(box(0.2, 0.03, 0.03, STEEL, x, 0.88 + i * 0.4, 0.06, i % 2 ? 0.75 : -0.75));
  }
  // The gantry and the sign's housing, with a hood over the face.
  parts.push(box(width + 0.24, 0.09, 0.1, STEEL, 0, GATE_HEIGHT));
  parts.push(box(GATE_SIGN.width + 0.14, GATE_SIGN.height + 0.14, 0.14, DARK, 0, GATE_SIGN.y, -0.02));
  parts.push(box(GATE_SIGN.width + 0.18, 0.05, 0.3, DARK, 0, GATE_SIGN.y + GATE_SIGN.height / 2 + 0.08, 0.1));
  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

export function buildGateModel(group: THREE.Group, width: number): GateModel {
  const frame = new THREE.Mesh(
    frameGeometry(width),
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.62 })
  );
  frame.castShadow = true;
  group.add(frame);

  // One material for every lit part, so the polarity flips everywhere at once.
  const topGlowMat = new THREE.MeshBasicMaterial({ color: 0x34d399, toneMapped: false });
  const lights: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const beacon = new THREE.CylinderGeometry(0.08, 0.1, 0.16, 10);
    beacon.translate(side * width * 0.5, GATE_HEIGHT + 0.12, 0);
    const strip = new THREE.CylinderGeometry(0.022, 0.022, GATE_HEIGHT - 0.95, 6);
    strip.translate(side * (width * 0.5 - 0.09), (GATE_HEIGHT + 0.75) / 2, 0.1);
    lights.push(beacon, strip);
  }
  group.add(new THREE.Mesh(mergeGeometries(lights)!, topGlowMat));
  lights.forEach((l) => l.dispose());

  const curtain = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.2, 1.6),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: topGlowMat.color } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float side = pow(abs(vUv.x - 0.5) * 2.0, 6.0);
          gl_FragColor = vec4(uColor, pow(1.0 - vUv.y, 2.4) * 0.42 + side * 0.16 + 0.05);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  curtain.position.y = 0.82;
  group.add(curtain);

  const canvas = document.createElement('canvas');
  canvas.width = GATE_SIGN.canvasWidth;
  canvas.height = GATE_SIGN.canvasHeight;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const panelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(GATE_SIGN.width, GATE_SIGN.height),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false })
  );
  panelMesh.position.set(0, GATE_SIGN.y, 0.07);
  group.add(panelMesh);
  return { panelMesh, topGlowMat, texture, canvas, ctx };
}

let ledGrid: CanvasPattern | null = null;

/** The unlit sign: near-black glass over an LED grid, edged in the colour the gate leans to. */
export function paintSignFace(ctx: CanvasRenderingContext2D, lit: string): void {
  const { canvasWidth: w, canvasHeight: h } = GATE_SIGN;
  ctx.fillStyle = '#0a0d0f';
  ctx.fillRect(0, 0, w, h);
  const wash = ctx.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, `${lit}4d`);
  wash.addColorStop(1, `${lit}14`);
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = lit;
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, w - 10, h - 10);
}

/** The dark lines between the LEDs, laid over the finished lettering. */
export function paintSignGrid(ctx: CanvasRenderingContext2D): void {
  if (!ledGrid) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 4;
    const t = tile.getContext('2d')!;
    t.fillStyle = 'rgba(0, 0, 0, 0.3)';
    t.fillRect(0, 0, 4, 1);
    t.fillRect(0, 0, 1, 4);
    ledGrid = ctx.createPattern(tile, 'repeat');
  }
  if (!ledGrid) return;
  ctx.fillStyle = ledGrid;
  ctx.fillRect(0, 0, GATE_SIGN.canvasWidth, GATE_SIGN.canvasHeight);
}
