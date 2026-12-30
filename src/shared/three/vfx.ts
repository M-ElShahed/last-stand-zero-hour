import * as THREE from 'three';

export interface GateSignOptions {
  width?: number;
  height?: number;
  topColor?: string;
  bottomColor?: string;
  bgColor?: string;
}

/**
 * Generates crisp canvas textures for multiplier/math/status gates across games.
 */
export function createGateSignTexture(
  topText: string,
  bottomText = '',
  options: GateSignOptions = {}
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = options.width ?? 512;
  canvas.height = options.height ?? 256;
  const ctx = canvas.getContext('2d')!;
  if (options.bgColor) {
    ctx.fillStyle = options.bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 16;

  ctx.fillStyle = options.topColor ?? '#ffffff';
  ctx.font = '900 104px Arial, sans-serif';
  ctx.fillText(topText, canvas.width / 2, bottomText ? canvas.height * 0.43 : canvas.height * 0.5);

  if (bottomText) {
    ctx.fillStyle = options.bottomColor ?? 'rgba(255,255,255,0.92)';
    ctx.font = '800 32px Arial, sans-serif';
    ctx.fillText(bottomText, canvas.width / 2, canvas.height * 0.8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a ground-aligned pulsing telegraph ring for boss attacks or hazards.
 */
export function createTelegraphRing(radius = 1.6, color = 0xef4444): THREE.Mesh {
  const geo = new THREE.RingGeometry(radius * 0.72, radius, 28);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.06;
  return mesh;
}

/**
 * Subtle hit-stop timer helper for crits, explosions, and boss kills.
 * Returns a scaled deltaTime (briefly paused or slowed) without stalling timers outside combat.
 */
export class HitStopController {
  private remainingSec = 0;
  private timeScale = 0.08;

  public trigger(durationSec = 0.045, slowScale = 0.08): void {
    const safeDur = Math.max(0, Math.min(0.16, durationSec));
    if (safeDur > this.remainingSec) {
      this.remainingSec = safeDur;
      this.timeScale = Math.max(0, Math.min(1, slowScale));
    }
  }

  public isActive(): boolean {
    return this.remainingSec > 0;
  }

  public step(rawDt: number): number {
    if (this.remainingSec <= 0) return rawDt;
    const clamped = Math.max(0, rawDt);
    this.remainingSec = Math.max(0, this.remainingSec - clamped);
    return clamped * this.timeScale;
  }

  public reset(): void {
    this.remainingSec = 0;
    this.timeScale = 0.08;
  }
}

export interface CameraShakeOffset {
  x: number;
  y: number;
  z: number;
  roll: number;
}

/**
 * Damped trauma-based camera shake controller (zero allocations per frame).
 */
export class CameraShakeController {
  private trauma = 0;
  private decayPerSec: number;
  private maxOffset: number;
  private maxRoll: number;
  private readonly out: CameraShakeOffset = { x: 0, y: 0, z: 0, roll: 0 };

  constructor(options: { decayPerSec?: number; maxOffset?: number; maxRoll?: number } = {}) {
    this.decayPerSec = options.decayPerSec ?? 2.8;
    this.maxOffset = options.maxOffset ?? 0.38;
    this.maxRoll = options.maxRoll ?? 0.035;
  }

  public addTrauma(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public step(dt: number): CameraShakeOffset {
    if (this.trauma <= 0.0001) {
      this.trauma = 0;
      this.out.x = 0;
      this.out.y = 0;
      this.out.z = 0;
      this.out.roll = 0;
      return this.out;
    }
    this.trauma = Math.max(0, this.trauma - Math.max(0, dt) * this.decayPerSec);
    const power = this.trauma * this.trauma;
    this.out.x = (Math.random() * 2 - 1) * this.maxOffset * power;
    this.out.y = (Math.random() * 2 - 1) * this.maxOffset * 0.7 * power;
    this.out.z = (Math.random() * 2 - 1) * this.maxOffset * 0.4 * power;
    this.out.roll = (Math.random() * 2 - 1) * this.maxRoll * power;
    return this.out;
  }

  public reset(): void {
    this.trauma = 0;
    this.out.x = 0;
    this.out.y = 0;
    this.out.z = 0;
    this.out.roll = 0;
  }
}

export type ParticleKind = 'spark' | 'blood' | 'acid' | 'armor' | 'muzzle';

export interface ParticleSpawnOptions {
  x: number;
  y: number;
  z: number;
  kind: ParticleKind;
  count?: number;
  speed?: number;
  spread?: number;
  size?: number;
  lifeSec?: number;
}

const PARTICLE_COLORS: Record<ParticleKind, number> = {
  spark: 0xfde047,
  blood: 0xb91c1c,
  acid: 0x84cc16,
  armor: 0x94a3b8,
  muzzle: 0xfbbf24,
};

interface PooledParticle {
  active: boolean;
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
  gravity: number;
}

/**
 * Pooled Three.js particle burst manager for mobile-safe combat VFX.
 * Reuses one shared geometry and pre-allocated meshes with zero per-burst allocations.
 */
export class ParticleBurstPool {
  public readonly group = new THREE.Group();
  private readonly geometry: THREE.BufferGeometry;
  private readonly materials: Record<ParticleKind, THREE.MeshBasicMaterial>;
  private readonly pool: PooledParticle[] = [];
  private cursor = 0;

  constructor(maxParticles = 96) {
    this.geometry = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    this.materials = {
      spark: new THREE.MeshBasicMaterial({ color: PARTICLE_COLORS.spark }),
      blood: new THREE.MeshBasicMaterial({ color: PARTICLE_COLORS.blood }),
      acid: new THREE.MeshBasicMaterial({ color: PARTICLE_COLORS.acid }),
      armor: new THREE.MeshBasicMaterial({ color: PARTICLE_COLORS.armor }),
      muzzle: new THREE.MeshBasicMaterial({ color: PARTICLE_COLORS.muzzle }),
    };

    for (let i = 0; i < maxParticles; i++) {
      const mesh = new THREE.Mesh(this.geometry, this.materials.spark);
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({
        active: false,
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.3,
        baseScale: 1,
        gravity: 11,
      });
    }
  }

  /** How many pooled particles are alive right now. */
  public activeCount(): number {
    let active = 0;
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].active) active++;
    }
    return active;
  }

  /** What a cast can still ask for without pushing the pool past its own capacity. */
  public room(): number {
    return Math.max(0, this.pool.length - this.activeCount());
  }

  public spawnBurst(opts: ParticleSpawnOptions): void {
    const count = Math.max(1, Math.min(18, opts.count ?? 6));
    const speed = opts.speed ?? (opts.kind === 'muzzle' ? 5.2 : 4.2);
    const spread = opts.spread ?? 1.0;
    const baseSize = opts.size ?? (opts.kind === 'muzzle' ? 1.35 : 0.9);
    const life = opts.lifeSec ?? (opts.kind === 'muzzle' ? 0.11 : 0.34);
    const mat = this.materials[opts.kind];
    const gravity = opts.kind === 'muzzle' ? 0 : 12.5;

    for (let i = 0; i < count; i++) {
      const p = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % this.pool.length;

      p.active = true;
      p.age = 0;
      p.life = life * (0.75 + Math.random() * 0.45);
      p.baseScale = baseSize * (0.7 + Math.random() * 0.6);
      p.gravity = gravity;

      p.mesh.material = mat;
      p.mesh.position.set(opts.x, opts.y, opts.z);
      p.mesh.scale.setScalar(p.baseScale);
      p.mesh.visible = true;

      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.vx = Math.cos(angle) * spd * spread;
      p.vz = Math.sin(angle) * spd * spread;
      p.vy = opts.kind === 'muzzle' ? (Math.random() - 0.5) * 1.2 : 2.1 + Math.random() * 3.1;
    }
  }

  public update(dt: number): void {
    if (dt <= 0) return;
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.04) {
        p.mesh.position.y = 0.04;
        p.vy *= -0.25;
      }
      const s = p.baseScale * (1 - p.age / p.life);
      p.mesh.scale.setScalar(Math.max(0.01, s));
    }
  }

  public clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i].active = false;
      this.pool[i].mesh.visible = false;
    }
  }

  public dispose(): void {
    this.clear();
    this.geometry.dispose();
    (Object.values(this.materials) as THREE.MeshBasicMaterial[]).forEach((m) => m.dispose());
  }
}

export type DecalKind = 'blood' | 'scorch' | 'acid';

const DECAL_COLORS: Record<DecalKind, number> = {
  blood: 0x5c1111,
  scorch: 0x18181b,
  acid: 0x4d7c0f,
};

interface PooledDecal {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  baseColor: number;
  baseOpacity: number;
  age: number;
  life: number;
}

function createSoftSplatterTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const blobs = [
    [32, 32, 18, 0.72],
    [22, 28, 9, 0.48],
    [42, 36, 10, 0.48],
    [28, 42, 8, 0.4],
    [38, 22, 7, 0.4],
  ];
  for (const [cx, cy, r, alpha] of blobs) {
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Ring-buffered soft-splatter ground decal pool (blood, scorch, acid) with smooth fade-out.
 */
export class GroundDecalPool {
  public readonly group = new THREE.Group();
  private readonly geometry: THREE.PlaneGeometry;
  private readonly texture: THREE.CanvasTexture | null;
  private readonly pool: PooledDecal[] = [];
  private cursor = 0;

  constructor(maxDecals = 24) {
    this.geometry = new THREE.PlaneGeometry(1.05, 1.05);
    this.texture = createSoftSplatterTexture();

    for (let i = 0; i < maxDecals; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: DECAL_COLORS.scorch,
        map: this.texture ?? undefined,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.geometry, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.025;
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({
        active: false,
        mesh,
        mat,
        baseColor: DECAL_COLORS.scorch,
        baseOpacity: 0.42,
        age: 0,
        life: 2.0,
      });
    }
  }

  public spawnDecal(x: number, z: number, kind: DecalKind, scale = 1, lifeSec = 2.0): void {
    const d = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    d.active = true;
    d.age = 0;
    d.life = Math.max(0.6, lifeSec);
    d.baseColor = DECAL_COLORS[kind];
    d.baseOpacity = kind === 'scorch' ? 0.5 : 0.38;
    d.mat.color.setHex(d.baseColor);
    d.mat.opacity = d.baseOpacity;
    d.mesh.position.set(x, 0.025, z);
    d.mesh.rotation.z = Math.random() * Math.PI * 2;
    d.mesh.scale.setScalar(scale * (0.8 + Math.random() * 0.25));
    d.mesh.visible = true;
  }

  public update(dt: number): void {
    if (dt <= 0) return;
    for (let i = 0; i < this.pool.length; i++) {
      const d = this.pool[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const progress = d.age / d.life;
      if (progress > 0.45) {
        const fade = Math.max(0, 1 - (progress - 0.45) / 0.55);
        d.mat.opacity = d.baseOpacity * fade;
      }
    }
  }

  public clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i].active = false;
      this.pool[i].mesh.visible = false;
    }
  }

  public dispose(): void {
    this.clear();
    this.geometry.dispose();
    this.texture?.dispose();
    for (const d of this.pool) {
      d.mat.dispose();
    }
  }
}
