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
