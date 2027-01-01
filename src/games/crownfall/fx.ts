/**
 * Crownfall's effects: dust, sparks, smoke, flashes and shock rings, all in one instanced draw.
 * Colour is premultiplied, so a glowing spark and a solid dust puff share the same material.
 */

import * as THREE from 'three';

export const CF_FX_CAPACITY = 420;

/** Shapes the shader draws: a soft puff, a hard-edged star, a ring lying on the ground. */
const PUFF = 0;
const STAR = 1;
const RING = 2;

interface Fx {
  shape: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  from: number;
  to: number;
  rot: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
  alpha: number;
  /** 0 covers what is behind it, 1 only adds light. */
  glow: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class CfFx {
  readonly mesh: THREE.InstancedMesh;
  private readonly live: Fx[] = [];
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();

  constructor() {
    const geometry = new THREE.PlaneGeometry(1, 1);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(CF_FX_CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(CF_FX_CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aLook', this.look);
    geometry.setAttribute('aTint', this.tint);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aLook; // size, rotation, shape, glow
        attribute vec4 aTint;
        varying vec2 vUv;
        varying vec4 vTint;
        varying vec2 vLook;
        void main() {
          vUv = uv * 2.0 - 1.0;
          vTint = aTint;
          vLook = aLook.zw;
          float c = cos(aLook.y), s = sin(aLook.y);
          vec2 p = mat2(c, s, -s, c) * position.xy * aLook.x;
          vec3 centre = instanceMatrix[3].xyz;
          vec4 view = aLook.z > 1.5
            ? viewMatrix * vec4(centre + vec3(p.x, 0.0, p.y), 1.0)
            : viewMatrix * vec4(centre, 1.0) + vec4(p, 0.0, 0.0);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec4 vTint;
        varying vec2 vLook;
        void main() {
          float r = length(vUv);
          float a;
          if (vLook.x < 0.5) a = smoothstep(1.0, 0.35, r);
          else if (vLook.x < 1.5) a = smoothstep(1.0, 0.0, pow(abs(vUv.x), 0.6) + pow(abs(vUv.y), 0.6));
          else a = smoothstep(0.62, 0.86, r) * smoothstep(1.0, 0.9, r);
          a *= vTint.a;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vTint.rgb, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vLook.y));
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, CF_FX_CAPACITY);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  get count(): number {
    return this.live.length;
  }

  private add(p: Partial<Omit<Fx, 'color'>> & { x: number; y: number; z: number; color: number; life: number; from: number }): void {
    // Full: the newest effect is the one the player is looking at, so the oldest makes room.
    if (this.live.length >= CF_FX_CAPACITY) this.live.shift();
    this.live.push({
      shape: PUFF, vx: 0, vy: 0, vz: 0, gravity: 0, drag: 0, rot: Math.random() * 6.28, alpha: 1, glow: 0,
      ...p,
      to: p.to ?? p.from,
      maxLife: p.life,
      color: new THREE.Color(p.color),
    });
  }

  /** Sparks thrown out of a point. */
  sparks(x: number, y: number, z: number, color: number, count = 6, force = 1): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28;
      const v = rand(1.5, 4.2) * force;
      this.add({ shape: STAR, x, y, z, vx: Math.cos(a) * v, vy: rand(1.5, 4.5) * force, vz: Math.sin(a) * v, gravity: 11, color, life: rand(0.25, 0.5), from: rand(0.35, 0.6), to: 0.08, glow: 0.7 });
    }
  }

  /** One fading dot behind a shot. */
  trail(x: number, y: number, z: number, color: number): void {
    this.add({ x, y, z, color, life: 0.22, from: 0.3, to: 0.06, alpha: 0.7, glow: 0.8 });
  }

  /** Dust kicked up at ground level. */
  dust(x: number, z: number, color: number, count = 1, force = 1): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28;
      const v = rand(0.3, 1.5) * force;
      this.add({ x: x + Math.cos(a) * 0.2, y: 0.2, z: z + Math.sin(a) * 0.2, vx: Math.cos(a) * v, vy: rand(0.3, 0.8), vz: Math.sin(a) * v, drag: 2.5, color, life: rand(0.5, 0.9), from: 0.35 * force, to: rand(0.9, 1.4) * force, alpha: 0.5 });
    }
  }

  /** A quick star where a blow lands. */
  hit(x: number, y: number, z: number, color: number, size = 1): void {
    this.add({ shape: STAR, x, y, z, color, life: 0.13, from: 0.9 * size, to: 1.7 * size, glow: 0.8 });
  }

  /** A ring running out along the ground. */
  ring(x: number, z: number, color: number, radius: number, life = 0.45): void {
    this.add({ shape: RING, x, y: 0.12, z, color, life, from: radius * 0.4, to: radius * 2, alpha: 0.85, glow: 0.45 });
  }

  /** Fire, smoke, flying grit and a shock ring. `size` 1 is a catapult stone. */
  explosion(x: number, z: number, size = 1): void {
    this.add({ x, y: 0.7, z, color: 0xfff3c4, life: 0.14, from: 1.6 * size, to: 3 * size, glow: 1 });
    this.ring(x, z, 0xffe2a8, 1.5 * size, 0.35);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28 + Math.random();
      this.add({ x, y: 0.5, z, vx: Math.cos(a) * 1.7 * size, vy: rand(1, 2.4), vz: Math.sin(a) * 1.7 * size, drag: 3, color: i % 2 ? 0xff8a1f : 0xffc53d, life: rand(0.25, 0.4), from: 0.8 * size, to: 0.25 * size, glow: 0.55 });
    }
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * 6.28;
      this.add({ x, y: 0.6, z, vx: Math.cos(a) * 0.9 * size, vy: rand(1.2, 2.2), vz: Math.sin(a) * 0.9 * size, drag: 1.6, color: 0x5b534d, life: rand(0.6, 1), from: 0.5 * size, to: 1.7 * size, alpha: 0.45 });
    }
    this.sparks(x, 0.6, z, 0xffb347, 6, 1.3 * size);
  }

  update(dt: number): void {
    const live = this.live;
    let n = 0;
    for (const p of live) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k;
      p.vz *= k;
      p.x += p.vx * dt;
      p.y = Math.max(0.08, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const t = 1 - p.life / p.maxLife;
      // Fast out, slow to settle: how a real puff or blast grows.
      const size = p.from + (p.to - p.from) * (1 - (1 - t) * (1 - t));
      this.mesh.setMatrixAt(n, this.m.makeTranslation(p.x, p.y, p.z));
      this.look.setXYZW(n, size, p.rot, p.shape, p.glow);
      this.tint.setXYZW(n, p.color.r, p.color.g, p.color.b, p.alpha * (1 - t * t));
      live[n++] = p;
    }
    live.length = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.look.needsUpdate = true;
    this.tint.needsUpdate = true;
  }

  clear(): void {
    this.live.length = 0;
    this.mesh.count = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
