import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { HORIZON_LAYERS, LOBBY_SKY, horizonBlocks, WIDEST_PORTRAIT_HALF_WIDTH } = await import(
  '../src/game/lobbyHorizon.ts'
);
const { lobbyFrameNdc } = await import('../src/game/lobbyFrame.ts');

const luminance = (hex) => {
  const channel = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((hex >> 16) & 0xff) + 0.7152 * channel((hex >> 8) & 0xff) + 0.0722 * channel(hex & 0xff);
};

test('the horizon is three distances, not one', () => {
  assert.equal(HORIZON_LAYERS.length, 3, 'a backdrop needs three distances to read as a place');
  const depths = HORIZON_LAYERS.map((l) => l.z);
  assert.equal(new Set(depths).size, 3, 'the three layers must sit at three distinct depths');
  for (const layer of HORIZON_LAYERS) assert.ok(layer.z < -3.6, `${layer.name} must be behind the framing pillars`);
});

test('atmosphere runs the right way: the farthest layer is the lightest', () => {
  const byDepth = [...HORIZON_LAYERS].sort((a, b) => a.z - b.z); // farthest first
  for (let i = 1; i < byDepth.length; i++) {
    assert.ok(
      luminance(byDepth[i - 1].color) > luminance(byDepth[i].color),
      `${byDepth[i - 1].name} (${byDepth[i - 1].z}) must be lighter than ${byDepth[i].name} (${byDepth[i].z})`
    );
  }
});

test('no skyline layer ends on screen: the cut edge was the whole problem', () => {
  for (const [w, h] of [[360, 844], [390, 844]]) {
    const aspect = w / h;
    for (const layer of HORIZON_LAYERS) {
      const blocks = horizonBlocks(layer, WIDEST_PORTRAIT_HALF_WIDTH);
      const first = blocks[0];
      const last = blocks[blocks.length - 1];
      const leftEdge = first.x - first.width / 2;
      const rightEdge = last.x + last.width / 2;
      const leftNdc = lobbyFrameNdc(leftEdge, 1, layer.z, aspect).x;
      const rightNdc = lobbyFrameNdc(rightEdge, 1, layer.z, aspect).x;
      assert.ok(leftNdc < -1, `${layer.name} starts at ndc.x ${leftNdc.toFixed(2)} on ${w}x${h}: its end is visible`);
      assert.ok(rightNdc > 1, `${layer.name} ends at ndc.x ${rightNdc.toFixed(2)} on ${w}x${h}: its end is visible`);
    }
  }
});

test('the sky dome is far enough out that its surface is never in frame', () => {
  assert.ok(LOBBY_SKY.radius > 20, 'a dome this close would clip through the framing pillars');
  const sky = LOBBY_SKY.stops.map(([, color]) => color);
  assert.ok(sky.length >= 4, 'a flat two-stop ramp reads as a band');
  const toLum = (css) => parseInt(css.slice(1), 16);
  assert.ok(
    luminance(toLum(LOBBY_SKY.stops[3][1])) > luminance(toLum(LOBBY_SKY.stops[0][1])),
    'the horizon must be lighter than the zenith, or the sky reads as a wall'
  );
});

test('the dome and the layers are what the backdrop actually builds', async () => {
  const env = await readFile(new URL('../src/game/environment.ts', import.meta.url), 'utf8');
  assert.match(env, /new THREE\.SphereGeometry\(LOBBY_SKY\.radius/, 'the sky must be a dome, not a plane');
  assert.match(env, /for \(const layer of HORIZON_LAYERS\)/, 'the layers must come from the module');
  assert.match(env, /horizonBlocks\(layer, WIDEST_PORTRAIT_HALF_WIDTH\)/);
  assert.doesNotMatch(env, /PlaneGeometry\(18, 14\)/, 'the single painted plane must be gone');
});
