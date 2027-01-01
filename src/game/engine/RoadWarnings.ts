import * as THREE from 'three';

/**
 * The marks that tell the player where not to stand.
 *
 * They are light thrown on the road, not coloured glass laid over it: the surface stays visible, the
 * edge is exact because the edge is what decides a hit, and the mark fills up so the moment of impact
 * can be read and not guessed.
 */

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LANE = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uProgress;
  uniform vec2 uSize;
  varying vec2 vUv;
  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;
    float fromPlayer = vUv.y * uSize.y;
    float edgeDist = (1.0 - across) * uSize.x * 0.5;
    float edge = smoothstep(0.0, 0.02, edgeDist) * smoothstep(0.1, 0.05, edgeDist);
    float glow = exp(-edgeDist * 4.5) * 0.4;
    // Arrows running at the player: where it comes from, without relying on the colour.
    float arrow = fract((fromPlayer - across * uSize.x * 0.42 + uTime * 7.0) / 2.3);
    float chevron = smoothstep(0.0, 0.05, arrow) * smoothstep(0.3, 0.22, arrow) * smoothstep(0.92, 0.72, across);
    // The charge runs down the lane; when it reaches the player, it lands.
    float front = 1.0 - uProgress;
    float filled = smoothstep(front - 0.01, front + 0.01, vUv.y);
    float lead = smoothstep(0.05, 0.0, abs(vUv.y - front));
    float urgent = smoothstep(0.72, 1.0, uProgress) * (0.5 + 0.5 * sin(uTime * 34.0));
    float ends = smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
    float alpha = edge * 0.95 + glow + chevron * (0.26 + filled * 0.34) + filled * 0.2 + lead * 0.4 + urgent * 0.2;
    vec3 color = mix(uColor, vec3(1.0, 0.78, 0.45), clamp(edge * 0.45 + lead * 0.7 + chevron * filled * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92) * ends);
    #include <colorspace_fragment>
  }
`;

const CIRCLE = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uProgress;
  varying vec2 vUv;
  void main() {
    vec2 d = (vUv - 0.5) * 2.0;
    float r = length(d);
    float rim = smoothstep(0.87, 0.91, r) * smoothstep(1.0, 0.97, r);
    float around = fract(atan(d.y, d.x) / 6.28318 * 12.0 + uTime * 0.6);
    float ticks = step(0.35, around) * smoothstep(0.76, 0.78, r) * smoothstep(0.84, 0.82, r);
    float filled = smoothstep(uProgress * 0.9 + 0.01, uProgress * 0.9 - 0.02, r);
    float lead = smoothstep(0.07, 0.0, abs(r - uProgress * 0.9));
    float urgent = smoothstep(0.72, 1.0, uProgress) * (0.5 + 0.5 * sin(uTime * 34.0)) * step(r, 0.97);
    float alpha = rim * 0.95 + ticks * 0.55 + filled * 0.3 + lead * 0.35 + urgent * 0.2 + step(r, 0.9) * 0.08;
    vec3 color = mix(uColor, vec3(1.0, 0.85, 0.6), clamp(rim * 0.4 + lead * 0.6, 0.0, 1.0));
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92) * step(r, 1.0));
    #include <colorspace_fragment>
  }
`;

const ACID = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 d = (vUv - 0.5) * 2.0;
    float r = length(d);
    float a = atan(d.y, d.x);
    float shore = 0.944 + 0.028 * sin(a * 5.0 + uSeed) + 0.014 * sin(a * 11.0 - uSeed + uTime * 1.5);
    float depth = shore - r;
    if (depth < 0.0) discard;
    float swirl = noise(d * 3.2 + vec2(uTime * 0.35, uSeed)) * 0.6 + noise(d * 7.0 - uTime * 0.5) * 0.4;
    vec3 color = mix(vec3(0.05, 0.14, 0.01), vec3(0.2, 0.42, 0.02), swirl);
    // Foam where it eats the road, and wet highlights on top.
    color = mix(color, vec3(0.75, 0.95, 0.25), smoothstep(0.1, 0.02, depth) * 0.9);
    color += vec3(0.8, 1.0, 0.6) * smoothstep(0.74, 0.84, noise(d * 5.0 + vec2(-uTime * 0.4, uSeed * 2.0))) * 0.55;
    vec2 cell = floor(d * 4.0);
    float beat = fract(uTime * 0.8 + hash(cell + uSeed));
    float bubble = length(fract(d * 4.0) - 0.5) * 2.0;
    color += vec3(0.6, 0.85, 0.2) * smoothstep(0.12, 0.0, abs(bubble - beat * 0.7)) * (1.0 - beat) * step(0.45, hash(cell * 1.7 + uSeed)) * 0.7;
    gl_FragColor = vec4(color, smoothstep(0.0, 0.05, depth) * 0.88);
    #include <colorspace_fragment>
  }
`;

type WarningMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

function flat(geometry: THREE.BufferGeometry, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, y: number): WarningMesh {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

/** A straight lane. Its near end is the player's, its far end is where the danger starts. */
export function createLaneWarning(halfWidth: number, length: number, color = 0xff2a1f): WarningMesh {
  return flat(new THREE.PlaneGeometry(halfWidth * 2, length), LANE, {
    uColor: { value: new THREE.Color(color) },
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uSize: { value: new THREE.Vector2(halfWidth * 2, length) },
  }, 0.085);
}

/** A circle drawn at the size it will hit, from the first frame. */
export function createCircleWarning(radius: number, color: number): WarningMesh {
  return flat(new THREE.PlaneGeometry(radius * 2, radius * 2), CIRCLE, {
    uColor: { value: new THREE.Color(color) },
    uTime: { value: 0 },
    uProgress: { value: 0 },
  }, 0.08);
}

export function createAcidPuddle(radius: number): WarningMesh {
  // The quad is bigger than the burn so that the shore, at its narrowest, still covers all of it.
  return flat(new THREE.PlaneGeometry(radius * 2.22, radius * 2.22), ACID, {
    uTime: { value: 0 },
    uSeed: { value: Math.random() * 20 },
  }, 0.07);
}

/** Moves a mark on. `progress` is 0 when it appears and 1 when it lands. */
export function updateRoadMark(mesh: THREE.Object3D, time: number, progress?: number): void {
  const uniforms = ((mesh as THREE.Mesh).material as THREE.ShaderMaterial).uniforms;
  uniforms.uTime.value = time;
  if (progress !== undefined) uniforms.uProgress.value = progress;
}
