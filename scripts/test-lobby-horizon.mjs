import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const {
  HORIZON_LAYERS,
  LOBBY_CLOUDS,
  LOBBY_SKY,
  blockRooftop,
  cloudPosition,
  LOBBY_SKY_STOPS,
  horizonBlocks,
  blockWindows,
  skyColorAt,
  WIDEST_PORTRAIT_HALF_WIDTH,
} = await import('../src/game/lobbyHorizon.ts');
const { lobbyFrameNdc, LOBBY_CAMERA } = await import('../src/game/lobbyFrame.ts');

const channel = (v) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lumRgb = ({ r, g, b }) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const lumHex = (hex) => lumRgb({ r: (hex >> 16) & 0xff, g: (hex >> 8) & 0xff, b: hex & 0xff });
const satRgb = ({ r, g, b }) => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
};

/** The highest elevation the lobby frame shows: the camera pitch plus half the vertical fov. */
const topOfFrameElevation = () => {
  const pitch = (Math.atan2(LOBBY_CAMERA.lookAtY - LOBBY_CAMERA.height, LOBBY_CAMERA.distance) * 180) / Math.PI;
  return pitch + LOBBY_CAMERA.fov / 2;
};

test('the top of the frame is turquoise sky, not white', () => {
  const top = skyColorAt(topOfFrameElevation());
  assert.ok(topOfFrameElevation() > 8 && topOfFrameElevation() < 18, 'the frame shows a thin sky band');
  assert.ok(satRgb(top) >= 0.35, `the sky band is washed out: saturation ${satRgb(top).toFixed(2)}`);
  assert.ok(lumRgb(top) < 0.55, `the sky band is too bright: luminance ${lumRgb(top).toFixed(2)}`);
  assert.ok(top.b > top.r && top.b > top.g, 'a daylight sky reads blue, not grey');
});

test('the light sits in the sky, and the sky has tone across the visible band', () => {
  const band = [];
  for (let e = 0.5; e <= topOfFrameElevation(); e += 0.5) band.push(lumRgb(skyColorAt(e)));
  const median = band.sort((a, b) => a - b)[Math.floor(band.length / 2)];
  assert.ok(median >= 0.2 && median <= 0.55, `sky band median luminance ${median.toFixed(2)} is out of range`);
  assert.ok(lumRgb(skyColorAt(0)) > lumRgb(skyColorAt(6)), 'the horizon must be lighter than the sky above it');
  assert.ok(lumRgb(skyColorAt(6)) > lumRgb(skyColorAt(40)), 'the sky must keep deepening above the frame');
});

test('the buildings are a mass with colour, not haze', () => {
  const skyAtHorizon = lumRgb(skyColorAt(0.5));
  for (const layer of HORIZON_LAYERS) {
    const lum = lumHex(layer.color);
    assert.ok(lum < skyAtHorizon, `${layer.name} is lighter than the sky it sits under`);
    const { r, g, b } = { r: (layer.color >> 16) & 0xff, g: (layer.color >> 8) & 0xff, b: layer.color & 0xff };
    assert.ok(satRgb({ r, g, b }) >= 0.2, `${layer.name} has no colour in it: saturation ${satRgb({ r, g, b }).toFixed(2)}`);
  }
  const byDepth = [...HORIZON_LAYERS].sort((a, b) => a.z - b.z);
  for (let i = 1; i < byDepth.length; i++) {
    assert.ok(
      lumHex(byDepth[i - 1].color) > lumHex(byDepth[i].color),
      `${byDepth[i - 1].name} must stay lighter than ${byDepth[i].name}`
    );
  }
});

test('windows read as windows, not as one bright band', () => {
  for (const layer of HORIZON_LAYERS) {
    const blocks = horizonBlocks(layer, WIDEST_PORTRAIT_HALF_WIDTH);
    const block = blocks[1];
    const panes = blockWindows(layer, block);
    assert.equal(panes.length, layer.windowRows * layer.windowCols, `${layer.name}: one pane per grid cell`);
    assert.ok(panes.length >= 4, `${layer.name}: a single pane per building is a dash, not a window row`);
    for (const pane of panes) {
      assert.ok(pane.width < block.width * 0.6, `${layer.name}: a pane spanning the facade is a band`);
      assert.ok(pane.height < block.height * 0.5, `${layer.name}: a pane this tall is a band`);
    }
    assert.ok(lumHex(layer.windowColor) > lumHex(layer.color), `${layer.name}: a window has to be lighter than its wall`);
    assert.ok(lumHex(layer.windowColor) < 0.75, `${layer.name}: window glare, luminance ${lumHex(layer.windowColor).toFixed(2)}`);
  }
});

test('no skyline layer ends on screen, and the horizon stays three distances', () => {
  assert.equal(HORIZON_LAYERS.length, 3);
  assert.equal(new Set(HORIZON_LAYERS.map((l) => l.z)).size, 3);
  for (const [w, h] of [[360, 844], [390, 844]]) {
    const aspect = w / h;
    for (const layer of HORIZON_LAYERS) {
      const blocks = horizonBlocks(layer, WIDEST_PORTRAIT_HALF_WIDTH);
      const first = blocks[0];
      const last = blocks[blocks.length - 1];
      assert.ok(lobbyFrameNdc(first.x - first.width / 2, 1, layer.z, aspect).x < -1, `${layer.name} starts on screen`);
      assert.ok(lobbyFrameNdc(last.x + last.width / 2, 1, layer.z, aspect).x > 1, `${layer.name} ends on screen`);
    }
  }
});

test('the dome is an elevation shader and the painted plane is gone', async () => {
  const env = await readFile(new URL('../src/game/environment.ts', import.meta.url), 'utf8');
  assert.ok(LOBBY_SKY.radius > 20, 'a dome this close would clip through the framing pillars');
  assert.match(env, /new THREE\.SphereGeometry\(LOBBY_SKY\.radius/, 'the sky must be a dome');
  assert.match(env, /degrees\(asin\(/, 'the sky gradient must be computed from elevation');
  assert.doesNotMatch(env, /PlaneGeometry\(18, 14\)/, 'the single painted plane must be gone');
  assert.doesNotMatch(env, /const skyTex = new THREE\.CanvasTexture/, 'a texture ramp put the visible band on its pale end');
  assert.match(env, /new THREE\.InstancedMesh/, 'a skyline of this many blocks must not be one mesh each');
  assert.match(env, /for \(const cloud of LOBBY_CLOUDS\)/, 'the clouds must come from the module');
  assert.match(env, /new THREE\.Sprite\(/, 'a cloud that does not face the camera is an edge-on plane');
  assert.match(env, /blockRooftop\(layer, block, i\)/, 'rooftop detail must come from the module');
  assert.ok(LOBBY_SKY_STOPS.length >= 5, 'a two stop ramp reads as a band');
});

test('there are clouds on screen, inside the band the frame shows', () => {
  assert.ok(LOBBY_CLOUDS.length >= 2, 'the painted panel had clouds; a dome with none was the withhold');
  const top = topOfFrameElevation();
  for (const cloud of LOBBY_CLOUDS) {
    assert.ok(cloud.elevation > 0 && cloud.elevation <= top, `a cloud at ${cloud.elevation} degrees is above the frame`);
    // Zaki's note on the first approved render: at 0.62 the clouds could read as compression noise
    // on a weak screen, so they carry real opacity now - but not so much that they blow out.
    assert.ok(cloud.opacity >= 0.55 && cloud.opacity <= 0.9, `cloud opacity ${cloud.opacity} is either invisible or blown out`);
    const p = cloudPosition(cloud);
    for (const [w, h] of [[360, 844], [390, 844]]) {
      const ndc = lobbyFrameNdc(p.x, p.y, p.z, w / h);
      assert.ok(Math.abs(ndc.x) < 0.95, `cloud at ${cloud.azimuth} deg is off the side on ${w}x${h}`);
      assert.ok(ndc.y > 0.2, `cloud at ${cloud.elevation} deg sits behind the hero on ${w}x${h}`);
    }
  }
});

test('the horizon is not burnt white', () => {
  assert.ok(lumRgb(skyColorAt(0)) <= 0.82, `horizon luminance ${lumRgb(skyColorAt(0)).toFixed(2)} is blown out`);
});

test('the skyline has silhouette, not a row of rectangles', () => {
  for (const layer of HORIZON_LAYERS) {
    const blocks = horizonBlocks(layer, WIDEST_PORTRAIT_HALF_WIDTH);
    const details = blocks.map((block, i) => blockRooftop(layer, block, i)).filter(Boolean);
    assert.ok(details.length >= 2, `${layer.name} needs rooftop detail`);
    assert.ok(
      new Set(details.map((d) => d.kind)).size >= 2,
      `${layer.name} needs both a setback and a mast, not one repeated shape`
    );
    for (const d of details) {
      assert.ok(d.height > 0 && d.width > 0, `${layer.name}: a rooftop detail with no size`);
      assert.ok(d.height < 0.5 * Math.max(...blocks.map((b) => b.height)), `${layer.name}: a rooftop taller than its block`);
    }
    const heights = new Set(blocks.map((b) => b.height));
    assert.ok(heights.size >= 3, `${layer.name}: blocks of one height are a wall`);
  }
});
