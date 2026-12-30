import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { codeOnly, readSource } from './lib-repo-source.mjs';

/**
 * The ground shadow, which Mahmoud described as "too many circles".
 *
 * A shadow is a silhouette seen from above: longer along the way the body faces than across it, and
 * soft at the edge. Every unit used to carry the same round disc, so a crowd read as a field of
 * identical coins. These tests hold the shape, the softness and the seeded variation, and then check
 * that the rig actually uses them - the wiring is the part that keeps going missing.
 */

async function load(relPath) {
  // Through the harness, not a file URL handed to readFile: one way to read source, so a Windows
  // checkout and a Linux one fail in the same place if the path is wrong.
  const source = await readSource(relPath);
  const out = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const shadow = await load('src/game/unitShadow.ts');

test('the footprint is an ellipse along the body, not a circle', () => {
  assert.ok(shadow.SHADOW_PLANE.length > shadow.SHADOW_PLANE.width, 'the long axis must be the facing axis');
  assert.ok(shadow.SHADOW_PLANE.length / shadow.SHADOW_PLANE.width >= 1.2, 'a barely-oval disc still reads as a circle');
});

test('the plane is laid flat, just above the road', () => {
  const shape = shadow.shadowTransform('hero:marcus:0');
  assert.equal(shape.rotationX, -Math.PI / 2);
  assert.ok(shape.positionY > 0 && shape.positionY < 0.1, 'high enough not to z-fight, low enough to be a shadow');
});

test('the same unit always gets the same shadow', () => {
  assert.deepEqual(shadow.shadowTransform('zombie:walker:7'), shadow.shadowTransform('zombie:walker:7'));
});

test('two units do not get the same shadow', () => {
  const seeds = ['hero:marcus:0', 'hero:elena:1', 'zombie:walker:2', 'zombie:runner:3', 'zombie:brute:4'];
  const shapes = seeds.map((seed) => shadow.shadowTransform(seed));
  for (const field of ['scaleX', 'scaleZ', 'yaw']) {
    const distinct = new Set(shapes.map((shape) => shape[field].toFixed(6)));
    assert.ok(distinct.size >= 4, `${field} is the same for too many units, so the crowd repeats`);
  }
});

test('the variation stays near the base size', () => {
  for (let i = 0; i < 200; i += 1) {
    const shape = shadow.shadowTransform(`zombie:walker:${i}`);
    assert.ok(shape.scaleX > 0.9 && shape.scaleX < 1.1, `scaleX ${shape.scaleX} left the range`);
    assert.ok(shape.scaleZ > 0.88 && shape.scaleZ < 1.12, `scaleZ ${shape.scaleZ} left the range`);
    assert.ok(Math.abs(shape.yaw) <= shadow.SHADOW_VARIATION.yaw + 1e-9, `yaw ${shape.yaw} left the range`);
  }
});

test('the rig uses the transform, and the soft edge lives in the alpha', async () => {
  const source = await readSource('src/game/characterMesh.ts');
  const rig = codeOnly(source);
  // The seed carries a string, which codeOnly blanks - so the seed is read from the source and the
  // call itself from the code.
  assert.match(source, /shadowTransform\(`hero:/, 'the hero rig does not seed its shadow');
  assert.match(source, /shadowTransform\(`zombie:/, 'the zombie rig does not seed its shadow');
  assert.equal((rig.match(/shadowTransform\(/g) || []).length, 2, 'both rigs must use the transform');
  // Called is not applied: the rig has to take all four values off the transform, or it is a circle
  // with a seed nobody reads.
  for (const field of ['shape.rotationX', 'shape.yaw', 'shape.scaleX', 'shape.scaleZ', 'shape.positionY']) {
    assert.equal((rig.match(new RegExp(field.replace('.', '\\.'), 'g')) || []).length, 2, `${field} is not applied by both rigs`);
  }
  assert.match(rig, /PlaneGeometry\(SHADOW_PLANE\.width, SHADOW_PLANE\.length\)/, 'the geometry is not the ellipse');
  assert.doesNotMatch(rig, /PlaneGeometry\(1\.15, 1\.15\)/, 'the circle is still there');

  const stops = [...source.matchAll(/addColorStop\(([\d.]+), 'rgba\(0, 0, 0, ([\d.]+)\)'\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.ok(stops.length >= 3, 'the shadow texture needs a gradient, not a flat fill');
  const alphas = stops.map(([, alpha]) => alpha);
  for (let i = 1; i < alphas.length; i += 1) {
    assert.ok(alphas[i] < alphas[i - 1], `the alpha must keep falling from the middle to the edge (stop ${i} is ${alphas[i]}, previous ${alphas[i - 1]})`);
  }
  assert.ok(alphas[alphas.length - 1] === 0, 'the outermost stop must be fully transparent, or the plane shows its edge');
  const softBand = stops.filter(([, alpha]) => alpha > 0 && alpha < alphas[0]).length;
  assert.ok(softBand >= 2, 'one step between solid and clear is a hard edge with extra words');
});
/**
 * The lamp halo cones, which Zaki traced to the same complaint: two open cones per road segment, four
 * segments, eight grey ellipses lying on the asphalt at the shoulder. They drew nothing - the lamp's own
 * light was already there - and they cost a submission each.
 */
test('the lamp halo cones are gone, and the bulb stays', async () => {
  const source = await readSource('src/game/environment.ts');
  const rig = codeOnly(source);
  assert.doesNotMatch(rig, /ConeGeometry/, 'a cone is still being built for a lamp');
  assert.doesNotMatch(rig, /lampHaloMat/, 'the halo material is still there');
  assert.match(rig, /lampGlowMat/, 'the bulb itself must stay: the lamp is still a lamp');
  assert.match(rig, /CylinderGeometry\(0\.08, 0\.11, 6\.2, 6\)/, 'the post must stay');
});
