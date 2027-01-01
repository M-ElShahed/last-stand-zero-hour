import * as THREE from 'three';

/**
 * Fire, smoke and dust for every explosion on the road.
 *
 * Every puff of every blast is one instance of one quad, so a whole barrage is a single draw call. Fire
 * adds light and smoke covers, in the same pass: the blending is premultiplied and each puff says how
 * much of it is light.
 */

/** Enough for the heaviest moment in the game: a four-shell barrage landing at once. */
const MAX_PUFFS = 180;

const enum Kind {
  Smoke,
  Fire,
  Flash,
  Spark,
  /** Flat on the road from here on. */
  Glow,
  Ring,
}

interface Puff {
  kind: Kind;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size: number;
  grow: number;
  spin: number;
  turn: number;
  age: number;
  life: number;
  cell: number;
  r: number; g: number; b: number;
}

const VERTEX = /* glsl */ `
  attribute vec4 aPlace;   // xyz, size
  attribute vec4 aLook;    // kind, life 0..1, turn, atlas cell
  attribute vec3 aTint;
  varying vec2 vUv;
  varying vec2 vCell;
  varying vec3 vTint;
  varying float vKind;
  varying float vLife;
  void main() {
    vUv = uv;
    vKind = aLook.x;
    vLife = aLook.y;
    vTint = aTint;
    vCell = vec2(mod(aLook.w, 2.0), floor(aLook.w / 2.0)) * 0.5;
    float c = cos(aLook.z), s = sin(aLook.z);
    vec2 q = mat2(c, s, -s, c) * position.xy * aPlace.w;
    vec4 view;
    if (aLook.x > 3.5) {
      view = viewMatrix * vec4(aPlace.xyz + vec3(q.x, 0.0, q.y), 1.0);
    } else {
      view = viewMatrix * vec4(aPlace.xyz, 1.0);
      view.xy += q;
    }
    gl_Position = projectionMatrix * view;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uPuffs;
  varying vec2 vUv;
  varying vec2 vCell;
  varying vec3 vTint;
  varying float vKind;
  varying float vLife;
  void main() {
    vec2 d = vUv - 0.5;
    float r = length(d) * 2.0;
    vec3 color;
    float alpha;
    float light = 1.0;
    if (vKind < 0.5) {
      float puff = texture2D(uPuffs, vCell + vUv * 0.5).r;
      alpha = puff * smoothstep(0.0, 0.18, vLife) * pow(1.0 - vLife, 1.1) * 0.85;
      color = vTint * (0.65 + puff * 0.55 + (vUv.y - 0.5) * 0.25);
      light = 0.0;
    } else if (vKind < 1.5) {
      float puff = texture2D(uPuffs, vCell + vUv * 0.5).r;
      float heat = clamp(puff * 1.12 - vLife * 0.95, 0.0, 1.0);
      // Embers, then the blast's own colour, then white heat.
      color = mix(vTint * vec3(0.3, 0.12, 0.1), vTint * vec3(0.95, 0.72, 0.7), smoothstep(0.05, 0.5, heat));
      color = mix(color, mix(vTint, vec3(1.0, 0.84, 0.52), 0.75), smoothstep(0.55, 1.1, heat));
      alpha = smoothstep(0.02, 0.45, heat) * 0.9;
      light = 0.28;
    } else if (vKind < 2.5) {
      float glare = pow(max(0.0, 1.0 - r), 2.2);
      color = mix(vTint, vec3(1.0, 0.95, 0.82), glare);
      alpha = glare * (1.0 - vLife);
    } else if (vKind < 3.5) {
      color = mix(vec3(1.0, 0.9, 0.6), vTint, vLife);
      alpha = smoothstep(1.0, 0.1, r) * (1.0 - vLife * vLife);
    } else if (vKind < 4.5) {
      color = vTint;
      alpha = pow(max(0.0, 1.0 - r), 1.6) * (1.0 - vLife) * 0.5;
    } else {
      float rim = smoothstep(0.74, 0.94, r) * smoothstep(1.0, 0.92, r);
      color = vTint;
      alpha = rim * pow(1.0 - vLife, 1.6) * 0.36;
      light = 0.5;
    }
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color * alpha, alpha * (1.0 - light));
    #include <colorspace_fragment>
  }
`;

/** Four different cauliflower puffs on one sheet, drawn once. */
function puffSheet(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalCompositeOperation = 'lighter';
  let seed = 7;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let cell = 0; cell < 4; cell++) {
    const cx = (cell % 2) * 128 + 64;
    const cy = Math.floor(cell / 2) * 128 + 64;
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2;
      const far = Math.sqrt(rand()) * 36;
      const size = 8 + rand() * 17 * (1 - far / 60);
      const x = cx + Math.cos(a) * far;
      const y = cy + Math.sin(a) * far;
      const g = ctx.createRadialGradient(x, y, 0, x, y, size);
      g.addColorStop(0, `rgba(255,255,255,${0.1 + rand() * 0.15})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - size, y - size, size * 2, size * 2);
    }
  }
  return new THREE.CanvasTexture(canvas);
}

export class BlastEffects {
  public readonly mesh: THREE.Mesh;
  private readonly puffs: Puff[] = [];
  private readonly place = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 4), 4);
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 4), 4);
  private readonly tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 3), 3);
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly color = new THREE.Color();

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('uv', quad.getAttribute('uv'));
    for (const [name, attribute] of [['aPlace', this.place], ['aLook', this.look], ['aTint', this.tint]] as const) {
      attribute.setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, attribute);
    }
    this.geometry.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPuffs: { value: puffSheet() } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  /** A full blast. `rich` is false on weak devices, which get the same shape from half the puffs. */
  public blast(x: number, z: number, radius: number, color: number, rich: boolean): void {
    const s = Math.min(1.5, 0.45 + radius * 0.2);
    const n = rich ? 1 : 0.5;
    this.add(Kind.Glow, x, 0.07, z, color, { size: s * 6.5, life: 0.34 });
    this.add(Kind.Ring, x, 0.1, z, 0xd8c7a8, { size: s * 1.6, grow: s * 15, life: 0.38 });
    this.add(Kind.Flash, x, s * 0.9, z, color, { size: s * 5.2, grow: s * 6, life: 0.13 });
    for (let i = 0; i < 9 * n; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = Math.random() * s * 2.6;
      this.add(Kind.Smoke, x + Math.cos(a) * s * 0.4, 0.5 + Math.random() * s * 0.8, z + Math.sin(a) * s * 0.4, 0x2b2723, {
        size: s * (1.5 + Math.random() * 0.9), grow: s * 2.2, life: 0.95 + Math.random() * 0.75,
        vx: Math.cos(a) * out, vy: 1.5 + Math.random() * 1.9, vz: Math.sin(a) * out,
      });
    }
    for (let i = 0; i < 10 * n; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = (0.8 + Math.random() * 2.6) * s;
      this.add(Kind.Fire, x + Math.cos(a) * s * 0.25, 0.45 + Math.random() * s * 0.5, z + Math.sin(a) * s * 0.25, color, {
        size: s * (1.1 + Math.random() * 0.8), grow: s * 2.4, life: 0.3 + Math.random() * 0.24,
        vx: Math.cos(a) * out, vy: 1.6 + Math.random() * 3.2 * s, vz: Math.sin(a) * out,
      });
    }
    for (let i = 0; i < 12 * n; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = 3 + Math.random() * 7;
      this.add(Kind.Spark, x, 0.6, z, color, {
        size: 0.1 + Math.random() * 0.12, life: 0.35 + Math.random() * 0.35,
        vx: Math.cos(a) * out, vy: 3 + Math.random() * 6.5, vz: Math.sin(a) * out,
      });
    }
  }

  /** A stamp on the road: a ring of dust and a little smoke, with no fire. */
  public stomp(x: number, z: number, radius: number, color: number): void {
    this.add(Kind.Ring, x, 0.1, z, color, { size: radius * 0.8, grow: radius * 6, life: 0.42 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.random();
      this.add(Kind.Smoke, x + Math.cos(a) * radius * 0.4, 0.3, z + Math.sin(a) * radius * 0.4, 0x8a7d6a, {
        size: 0.8 + Math.random() * 0.5, grow: 1.6, life: 0.5 + Math.random() * 0.25,
        vx: Math.cos(a) * radius * 1.6, vy: 0.6, vz: Math.sin(a) * radius * 1.6,
      });
    }
  }

  /** `drift` is how far the road moved, so smoke stays over the spot that burned. */
  public update(dt: number, drift: number): void {
    if (this.puffs.length === 0) {
      this.mesh.visible = false;
      return;
    }
    let live = 0;
    for (const p of this.puffs) {
      p.age += dt;
      if (p.age >= p.life) continue;
      if (p.kind === Kind.Spark) p.vy -= 15 * dt;
      const drag = p.kind === Kind.Spark ? 1 : Math.max(0, 1 - dt * 2.4);
      p.vx *= drag;
      p.vz *= drag;
      if (p.kind === Kind.Fire) p.vy *= drag;
      p.x += p.vx * dt;
      p.y = Math.max(0.06, p.y + p.vy * dt);
      p.z += p.vz * dt + drift;
      p.size += p.grow * dt;
      p.turn += p.spin * dt;
      this.puffs[live++] = p;
    }
    this.puffs.length = live;
    // Smoke first, so fire and sparks burn through it.
    let i = 0;
    for (const smoke of [true, false]) {
      for (const p of this.puffs) {
        if ((p.kind === Kind.Smoke) !== smoke) continue;
        this.place.setXYZW(i, p.x, p.y, p.z, p.size);
        this.look.setXYZW(i, p.kind, p.age / p.life, p.turn, p.cell);
        this.tint.setXYZ(i, p.r, p.g, p.b);
        i++;
      }
    }
    this.geometry.instanceCount = i;
    this.place.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true;
    this.mesh.visible = i > 0;
  }

  public clear(): void {
    this.puffs.length = 0;
    this.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  public dispose(): void {
    (this.material.uniforms.uPuffs.value as THREE.Texture).dispose();
    this.material.dispose();
    this.geometry.dispose();
  }

  private add(
    kind: Kind, x: number, y: number, z: number, color: number,
    o: { size: number; life: number; grow?: number; vx?: number; vy?: number; vz?: number }
  ): void {
    if (this.puffs.length >= MAX_PUFFS) return;
    this.color.setHex(color);
    this.puffs.push({
      kind, x, y, z,
      vx: o.vx ?? 0, vy: o.vy ?? 0, vz: o.vz ?? 0,
      size: o.size, grow: o.grow ?? 0, life: o.life, age: 0,
      spin: (Math.random() - 0.5) * 1.6, turn: Math.random() * Math.PI * 2,
      cell: Math.floor(Math.random() * 4),
      r: this.color.r, g: this.color.g, b: this.color.b,
    });
  }
}
