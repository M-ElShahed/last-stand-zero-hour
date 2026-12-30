import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { OUTPOST_PROPS, OUTPOST_MATERIALS, HERO_SILHOUETTE, lobbyFrameNdc, LOBBY_CAMERA } = await import(
  '../src/game/lobbyFrame.ts'
);
const { HORIZON_LAYERS } = await import('../src/game/lobbyHorizon.ts');
const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
const env = await readFile(new URL('../src/game/environment.ts', import.meta.url), 'utf8');

const ASPECTS = [
  [360, 844],
  [390, 844],
];
const WIDE_PROP = 0.5;

test('every outpost prop is inside the portrait frame it ships on', () => {
  for (const [w, h] of ASPECTS) {
    const aspect = w / h;
    for (const p of OUTPOST_PROPS) {
      const centre = lobbyFrameNdc(p.x, p.y, p.z, aspect);
      assert.ok(Math.abs(centre.x) <= 0.95, `${p.name} sits at ndc.x ${centre.x.toFixed(2)} on ${w}x${h}`);
      // The apron is the ground itself and is allowed to run past the frame; props are not.
      if (p.name !== 'apron') {
        for (const edge of [p.x - p.width / 2, p.x + p.width / 2]) {
          assert.ok(
            Math.abs(lobbyFrameNdc(edge, p.y, p.z, aspect).x) <= 1,
            `${p.name} has an edge off screen on ${w}x${h}`
          );
        }
      }
    }
  }
});

test('nothing wide is also tall: that is the grey wall', () => {
  for (const p of OUTPOST_PROPS) {
    if (p.width < WIDE_PROP) continue;
    const top = lobbyFrameNdc(p.x, p.y + p.height / 2, p.z, 360 / 844).y;
    assert.ok(top <= 0.25, `${p.name} is ${p.width} wide and reaches ndc.y ${top.toFixed(2)}: that walls off the skyline`);
  }
});

test('what reaches into the sky band is thin: a mast or a small head, never a panel', () => {
  for (const p of OUTPOST_PROPS) {
    const top = lobbyFrameNdc(p.x, p.y + p.height / 2, p.z, 360 / 844).y;
    if (top < 0.3) continue; // ground markings and the apron stay low
    const left = lobbyFrameNdc(p.x - p.width / 2, p.y, p.z, 360 / 844).x;
    const right = lobbyFrameNdc(p.x + p.width / 2, p.y, p.z, 360 / 844).x;
    const cover = right - left;
    const ceiling = p.kind === 'mast' || p.kind === 'post' ? 0.08 : 0.18;
    assert.ok(cover <= ceiling, `${p.name} (${p.kind}) covers ${cover.toFixed(2)} of the frame width, ceiling ${ceiling}`);
    assert.ok(top <= 0.72, `${p.name} reaches ndc.y ${top.toFixed(2)}, into the far skyline`);
  }
});

test('the props leave the skyline open across the band it occupies', () => {
  // Everything that reaches into the skyline's own band, measured across the frame: a mast or two
  // is a base with antennas; a run of them is a wall.
  const nearTop = Math.max(
    ...HORIZON_LAYERS.map((l) => lobbyFrameNdc(0, Math.max(...l.heights) - 0.28, l.z, 360 / 844).y)
  );
  const spans = [];
  for (const p of OUTPOST_PROPS) {
    const top = lobbyFrameNdc(p.x, p.y + p.height / 2, p.z, 360 / 844).y;
    if (top < 0.3) continue;
    const left = Math.max(-1, lobbyFrameNdc(p.x - p.width / 2, p.y, p.z, 360 / 844).x);
    const right = Math.min(1, lobbyFrameNdc(p.x + p.width / 2, p.y, p.z, 360 / 844).x);
    if (right > left) spans.push([left, right]);
  }
  // Union, not sum: two masts standing in the same line of sight cover it once.
  spans.sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let cursor = -1;
  for (const [left, right] of spans) {
    const from = Math.max(left, cursor);
    if (right > from) {
      covered += right - from;
      cursor = right;
    }
  }
  assert.ok(covered <= 0.45, `props cover ${covered.toFixed(2)} of the skyline band; the skyline has to stay open`);
  assert.ok(nearTop > 0.3, 'the skyline has to be in that band for this to mean anything');
});

test('the props are PBR and the flat pieces take the hero shadow', () => {
  const start = env.indexOf('export function buildOutpostProps');
  assert.ok(start > -1, 'the props builder must exist');
  const body = env.slice(start, env.indexOf('\n}\n', start));
  assert.match(body, /MeshStandardMaterial/, 'props must take the daylight rig');
  assert.doesNotMatch(body, /MeshBasicMaterial/, 'an unlit prop cannot receive a shadow');
  assert.match(body, /receiveShadow = true/, 'the apron must receive the hero shadow');
  assert.match(body, /castShadow = true/, 'a mast with no shadow floats');
  assert.match(env, /group\.add\(buildOutpostProps\(\)\)/, 'the props must actually be in the backdrop');
  assert.doesNotMatch(env, /farWall|farWallMesh/, 'no flat wall behind the hero');
});

test('the engine frames the lobby with the pose the test projects with', () => {
  assert.match(engine, /this\.camera\.position\.set\(0, LOBBY_CAMERA\.height, LOBBY_CAMERA\.distance\)/);
  assert.match(engine, /this\.camera\.lookAt\(0, LOBBY_CAMERA\.lookAtY, 0\)/);
  assert.ok(LOBBY_CAMERA.distance > 0 && LOBBY_CAMERA.height > 0);
});

const lumOf = (hex) => {
  const channel = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((hex >> 16) & 0xff) + 0.7152 * channel((hex >> 8) & 0xff) + 0.0722 * channel(hex & 0xff);
};
const contrastOf = (a, b) => {
  const [hi, lo] = [lumOf(a), lumOf(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('the helipad H is readable on its own deck', () => {
  const ratio = contrastOf(OUTPOST_MATERIALS.marking, OUTPOST_MATERIALS.padDeck);
  assert.ok(ratio >= 4.5, `marking on deck is ${ratio.toFixed(2)}:1: white on white erases the H`);
  assert.ok(lumOf(OUTPOST_MATERIALS.padDeck) < lumOf(OUTPOST_MATERIALS.marking), 'the deck must be the dark one');
});

test('the masts stay visible against the near skyline layer', () => {
  const nearLayer = HORIZON_LAYERS.find((l) => l.name === 'near');
  const ratio = contrastOf(OUTPOST_MATERIALS.mast, nearLayer.color);
  assert.ok(ratio >= 2.2, `mast against the near layer is ${ratio.toFixed(2)}:1: a dark mast on dark buildings disappears`);
  assert.ok(lumOf(OUTPOST_MATERIALS.mast) > lumOf(nearLayer.color), 'the mast must be the lighter of the two');
});

test('the helipad marking is not standing behind the hero', () => {
  // The gap Zaki found on the render: contrast passed, the frame passed, and the letter itself was
  // behind the character. Anything the frame is meant to show has to clear the body in front of it.
  for (const [w, h] of ASPECTS) {
    const aspect = w / h;
    const heroLeft = lobbyFrameNdc(-HERO_SILHOUETTE.halfWidth, 1, HERO_SILHOUETTE.z, aspect).x;
    const heroRight = lobbyFrameNdc(HERO_SILHOUETTE.halfWidth, 1, HERO_SILHOUETTE.z, aspect).x;
    for (const p of OUTPOST_PROPS.filter((prop) => prop.name.startsWith('helipad') && prop.kind === 'slab')) {
      const left = lobbyFrameNdc(p.x - p.width / 2, p.y, p.z, aspect).x;
      const right = lobbyFrameNdc(p.x + p.width / 2, p.y, p.z, aspect).x;
      const clear = left >= heroRight + 0.01 || right <= heroLeft - 0.01;
      assert.ok(
        clear,
        `${p.name} spans ${left.toFixed(2)}..${right.toFixed(2)} and the hero covers ${heroLeft.toFixed(2)}..${heroRight.toFixed(2)} on ${w}x${h}`
      );
    }
  }
});

test('the pad reads as a deck: a light rim under a darker deck', () => {
  const ring = OUTPOST_PROPS.find((p) => p.name === 'helipadRing');
  const disc = OUTPOST_PROPS.find((p) => p.name === 'helipadDisc');
  assert.ok(ring && disc, 'the deck needs its rim');
  assert.ok(ring.width > disc.width, 'the rim has to peek out past the deck');
  assert.ok(ring.y < disc.y, 'the rim sits under the deck');
  assert.ok(lumOf(OUTPOST_MATERIALS.deckRing) > lumOf(OUTPOST_MATERIALS.padDeck), 'the rim must be the lighter one');
  assert.ok(
    contrastOf(OUTPOST_MATERIALS.deckRing, OUTPOST_MATERIALS.padDeck) >= 2.5,
    'a rim that does not read against its deck is not a rim'
  );
});
