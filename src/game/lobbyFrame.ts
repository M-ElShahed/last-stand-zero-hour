/**
 * The lobby's framing, as numbers a test can read.
 *
 * The lobby camera is the combat camera (48 degree vertical fov) parked at a fixed pose looking at
 * the hero. That pose is what decides whether anything behind the pedestal is actually on screen:
 * on a portrait phone the horizontal field is only ~43% of the vertical one, so a prop placed at a
 * comfortable-looking x is off the side of the screen. `lobbyFrameNdc` answers "is this point in
 * frame" for the real aspect ratios the game ships on.
 */
export const LOBBY_CAMERA = {
  fov: 48,
  height: 1.54,
  distance: 5.75,
  lookAtY: 0.36,
} as const;

export interface Ndc {
  x: number;
  y: number;
}

/** Project a world point into the lobby camera's normalised device coords (-1..1 is on screen). */
export function lobbyFrameNdc(x: number, y: number, z: number, aspect: number, fov: number = LOBBY_CAMERA.fov): Ndc {
  const cam: [number, number, number] = [0, LOBBY_CAMERA.height, LOBBY_CAMERA.distance];
  const target: [number, number, number] = [0, LOBBY_CAMERA.lookAtY, 0];

  const f = normalise([target[0] - cam[0], target[1] - cam[1], target[2] - cam[2]]);
  const r = normalise(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const d: [number, number, number] = [x - cam[0], y - cam[1], z - cam[2]];

  const depth = dot(d, f);
  const tanV = Math.tan((fov * Math.PI) / 360);
  const tanH = tanV * aspect;
  return { x: dot(d, r) / (tanH * depth), y: dot(d, u) / (tanV * depth) };
}

const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalise = (a: number[]): [number, number, number] => {
  const n = Math.sqrt(dot(a, a)) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/**
 * Where each piece of the outpost stands.
 *
 * The frame budget for the lobby outpost, kept as a guard rather than as shipped geometry.
 *
 * The lobby camera is the combat camera parked close to the hero, and on a portrait phone the
 * horizontal field is narrow enough that a prop at x = -3.6 is simply off the side of the screen:
 * at 360x844 the visible half-width is 2.3 at z=-6.5 and 2.76 at z=-9. A first attempt at the
 * outpost placed the radar, the antennae and the floodlights outside that and was withdrawn.
 *
 * Nothing builds from these anchors today - the lobby backdrop is the painted panel again. They
 * stay so the next attempt starts inside the frame instead of rediscovering it, and the test
 * projects each one at the shipping aspect ratios. Being inside the frame is necessary, never
 * sufficient: a projection that passes can still read as a wall, which is why the next attempt
 * starts from a render rather than from this file.
 */
export const OUTPOST_ANCHORS = {
  apron: { x: 0, y: -0.24, z: -6.4 },
  helipad: { x: 0.4, y: 0.02, z: -6.9 },
  radarMast: { x: -1.9, y: 1.6, z: -9.2 },
  radarDish: { x: -1.9, y: 3.3, z: -9.2 },
  antennaShort: { x: 1.35, y: 1.15, z: -9.0 },
  antennaTall: { x: 1.95, y: 1.6, z: -9.0 },
  floodlightWest: { x: -1.5, y: 1.8, z: -5.4 },
  floodlightEast: { x: 1.5, y: 1.8, z: -5.4 },
} as const;

/**
 * The outpost props that stand on the apron, with their sizes.
 *
 * The rule these encode, and the reason the two earlier attempts failed: nothing here may wall off
 * the skyline. A prop is either wide and low - the apron, the helipad marking, the barrier - or
 * thin and tall - a mast, a pole, an antenna. Nothing is wide and tall, because that is a grey wall
 * with a picture painted behind it.
 */
export type OutpostPropKind = 'slab' | 'disc' | 'mast' | 'housing' | 'post';

export interface OutpostProp {
  name: string;
  kind: OutpostPropKind;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
}

export const OUTPOST_PROPS: readonly OutpostProp[] = [
  { name: 'apron', kind: 'slab', x: 0, y: -0.32, z: -6.2, width: 9, height: 0.3, depth: 6.4 },
  { name: 'helipadRing', kind: 'disc', x: 0.4, y: -0.2, z: -6.9, width: 4.0, height: 0.05, depth: 4.0 },
  { name: 'helipadDisc', kind: 'disc', x: 0.4, y: -0.15, z: -6.9, width: 3.6, height: 0.06, depth: 3.6 },
  // The H sits on the right half of the disc on purpose. Centred, its left bar stood exactly where
  // the hero stands and the marking read as one white stripe beside his leg: the contrast and the
  // frame tests both passed while the letter was behind the character.
  { name: 'helipadBarA', kind: 'slab', x: 1.42, y: -0.11, z: -6.9, width: 0.22, height: 0.03, depth: 1.3 },
  { name: 'helipadBarB', kind: 'slab', x: 1.9, y: -0.11, z: -6.9, width: 0.22, height: 0.03, depth: 1.3 },
  { name: 'helipadCross', kind: 'slab', x: 1.66, y: -0.11, z: -6.9, width: 0.48, height: 0.03, depth: 0.22 },
  { name: 'radarMast', kind: 'mast', x: -1.9, y: 1.05, z: -9.2, width: 0.1, height: 2.3, depth: 0.1 },
  { name: 'radarDish', kind: 'housing', x: -1.9, y: 2.2, z: -9.2, width: 0.44, height: 0.34, depth: 0.2 },
  { name: 'antennaShort', kind: 'mast', x: 1.35, y: 0.95, z: -9.0, width: 0.07, height: 2.0, depth: 0.07 },
  { name: 'antennaTall', kind: 'mast', x: 1.95, y: 1.2, z: -9.0, width: 0.07, height: 2.5, depth: 0.07 },
  { name: 'floodlightWest', kind: 'mast', x: -1.5, y: 1.05, z: -5.4, width: 0.12, height: 2.2, depth: 0.12 },
  { name: 'floodlightEast', kind: 'mast', x: 1.5, y: 1.05, z: -5.4, width: 0.12, height: 2.2, depth: 0.12 },
  { name: 'floodlightHeadW', kind: 'housing', x: -1.42, y: 2.12, z: -5.4, width: 0.22, height: 0.16, depth: 0.22 },
  { name: 'floodlightHeadE', kind: 'housing', x: 1.42, y: 2.12, z: -5.4, width: 0.22, height: 0.16, depth: 0.22 },
  { name: 'barrierA', kind: 'post', x: -1.6, y: 0.21, z: -3.95, width: 0.14, height: 0.42, depth: 0.14 },
  { name: 'barrierB', kind: 'post', x: -0.55, y: 0.21, z: -3.95, width: 0.14, height: 0.42, depth: 0.14 },
  { name: 'barrierC', kind: 'post', x: 0.55, y: 0.21, z: -3.95, width: 0.14, height: 0.42, depth: 0.14 },
  { name: 'barrierD', kind: 'post', x: 1.6, y: 0.21, z: -3.95, width: 0.14, height: 0.42, depth: 0.14 },
];

/**
 * Outpost materials, by hex, so the legibility checks can read them.
 *
 * The first render of the props shipped the helipad disc in the same white as its own H marking:
 * white on white, the H disappeared and the pad read as a flat white disc behind the hero's knees.
 * The disc is dark concrete now and only the marking is white. The masts are galvanised rather than
 * dark steel, because against the dark near skyline layer a dark mast is invisible.
 */
export const OUTPOST_MATERIALS = {
  apron: 0x5c6572,
  padDeck: 0x47525f,
  // A light rim peeking out from under the deck: on its own the dark disc read as a cut-out, not
  // as something the hero is standing above.
  deckRing: 0xcbd8e6,
  marking: 0xe8eef5,
  mast: 0x9aa7b6,
  head: 0x6b7889,
  barrier: 0xf59e0b,
} as const;

/**
 * The hero's silhouette, as a box the tests can project.
 *
 * This is the gap Zaki found: the marking's contrast and the frame both passed while the letter
 * itself stood behind the character. Anything the frame is supposed to show has to be checked
 * against the body in front of it, not only against the screen edges.
 */
export const HERO_SILHOUETTE = { halfWidth: 0.55, top: 2.0, z: 0 } as const;
