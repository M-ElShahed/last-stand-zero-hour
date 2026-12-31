/**
 * What is in the air: rain, dust, mist, petals or embers.
 *
 * One object and one draw call for any of them, and no work per drop: the field is built twice over along
 * the way it moves and slides as a whole, so when it has gone its own length it is back where it began.
 */

import * as THREE from 'three';
import type { WeatherKind } from './cityLook';
import { createGlow, hash } from './cityTextures';

export interface CityWeather {
  object: THREE.Object3D;
  update(dt: number): void;
  dispose(): void;
}

interface WeatherSpec {
  count: number;
  color: number;
  opacity: number;
  /** Point size in metres; ignored by rain, which is drawn as streaks. */
  size: number;
  /** Metres a second along each axis. */
  velocity: [number, number, number];
  additive?: boolean;
}

const SPECS: Record<WeatherKind, WeatherSpec> = {
  rain: { count: 520, color: 0xdcecf4, opacity: 0.34, size: 0, velocity: [0, -19, 0] },
  drizzle: { count: 200, color: 0xf4fafc, opacity: 0.22, size: 0, velocity: [0, -12, 0] },
  dust: { count: 110, color: 0xf0cf9c, opacity: 0.2, size: 1.5, velocity: [3.4, 0, 0] },
  mist: { count: 34, color: 0xf4faf6, opacity: 0.17, size: 7, velocity: [0.55, 0, 0] },
  petals: { count: 130, color: 0xb48ae8, opacity: 0.9, size: 0.17, velocity: [0, -0.95, 0] },
  embers: { count: 110, color: 0xffa040, opacity: 0.9, size: 0.15, velocity: [0, 1.25, 0], additive: true },
};

/** Room the weather fills: across the road, up past the camera, and down to where zombies walk in. */
const FIELD = { x: 24, y: 10, z: 46 } as const;

export function createCityWeather(kind: WeatherKind, share = 1): CityWeather {
  const spec = SPECS[kind];
  const count = Math.max(8, Math.round(spec.count * share));
  const axis = spec.velocity[0] ? 'x' : 'y';
  const speed = spec.velocity[0] || spec.velocity[1];
  const span = FIELD[axis];
  const streaks = spec.size === 0;

  const points: number[] = [];
  for (let i = 0; i < count; i++) {
    const p = [(hash(i, 1) - 0.5) * FIELD.x, hash(i, 2) * FIELD.y, 11 - hash(i, 3) * FIELD.z];
    // Mist and dust lie along the ground.
    if (axis === 'x') p[1] = kind === 'mist' ? 0.4 + hash(i, 2) * 1.6 : hash(i, 2) ** 2 * 5;
    for (const copy of [0, 1]) {
      const at = [...p];
      at[axis === 'x' ? 0 : 1] -= Math.sign(speed) * copy * span;
      points.push(...at);
      if (streaks) points.push(at[0] + 0.03, at[1] + 0.42 + hash(i, 4) * 0.3, at[2]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));

  const shared = { color: spec.color, opacity: spec.opacity, transparent: true, depthWrite: false };
  const map = streaks ? null : createGlow();
  const material = streaks
    ? new THREE.LineBasicMaterial(shared)
    : new THREE.PointsMaterial({
        ...shared, map, size: spec.size, blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
  const object = streaks
    ? new THREE.LineSegments(geometry, material)
    : new THREE.Points(geometry, material);
  // The field is always around the camera, and its box is moved by hand.
  object.frustumCulled = false;

  let travelled = 0;
  let age = 0;
  return {
    object,
    update(dt) {
      travelled = (travelled + Math.abs(speed) * dt) % span;
      age += dt;
      object.position[axis] = Math.sign(speed) * travelled;
      if (kind === 'petals' || kind === 'embers') object.position.x = Math.sin(age * 0.8) * 0.5;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      map?.dispose();
    },
  };
}
