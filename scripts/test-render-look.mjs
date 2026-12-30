import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

/**
 * The light rig, checked as a shape rather than as numbers.
 *
 * The rig had a warm key, a cool fill and ambient light, and it still left the hero without an edge:
 * both sides lit, neither edge, and a dark rig on a dark road has no line where one ends. In combat
 * he is 29x104 CSS px, so the silhouette is most of what a player sees of him.
 *
 * A retune is expected to change every value in `renderLook.ts` and keep this file green. What it
 * must not survive is the rig losing its direction: a rim that is not behind the hero, a rim as
 * strong as the key, or the ambient pair growing until the key stops being the light that shapes
 * the frame. The last two tests are the ones that catch a revert of the wiring, which is how this
 * repo keeps losing features - the numbers were right and nothing used them.
 */

async function loadTs(relPath) {
  const source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

// Line endings are normalised before matching: a Windows checkout has CRLF and a multi-line regex
// written with \n would fail for a reason that has nothing to do with the code.
const readSource = async (relPath) =>
  (await readFile(new URL(relPath, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');

const look = await loadTs('../src/game/renderLook.ts');
const engine = await readSource('../src/game/GameEngine.ts');

test('the key is warm and the rim is cool, so the frame has two sides', () => {
  assert.ok(look.keyIsWarm(look.KEY_LIGHT), 'the sun is the warm light');
  assert.ok(look.keyIsCool(look.RIM_LIGHT), 'the rim is the cool one');
});

test('the rim is on the far side of the hero from the camera', () => {
  // The camera sits at +z looking down -z, so the far side is -z: a light there is hidden behind the
  // subject and only its edge shows. In front of him it lights the face the player already sees.
  assert.ok(look.isBehindHero(look.RIM_LIGHT), 'a rim on the camera side is just a second fill');
  assert.equal(look.isBehindHero(look.KEY_LIGHT), false, 'the key stays on the camera side, where it shapes');
});

test('the rim separates rather than illuminates', () => {
  assert.ok(look.RIM_LIGHT.intensity > 0, 'a rim at zero is not wired');
  assert.ok(
    look.RIM_LIGHT.intensity < look.KEY_LIGHT.intensity,
    'a rim as strong as the key is a second key and the frame loses its direction'
  );
});

test('the ambient pair never outgrows the key', () => {
  assert.ok(look.frameHasDirection(), 'the key must stay the strongest light in the frame');
});

test('the engine builds the rig from the module, not from literals beside it', () => {
  for (const name of ['KEY_LIGHT', 'FILL_LIGHT', 'RIM_LIGHT', 'AMBIENT_LIGHT', 'HEMI_LIGHT', 'TONE']) {
    assert.match(
      engine,
      new RegExp(`import \\{[\\s\\S]{0,300}?${name}[\\s\\S]{0,300}?\\} from '\\./renderLook';`),
      `${name} must come from renderLook`
    );
  }
  assert.match(engine, /new THREE\.DirectionalLight\(RIM_LIGHT\.color, RIM_LIGHT\.intensity\)/);
  assert.match(engine, /this\.rimLight\.position\.set\(\.\.\.RIM_LIGHT\.position\)/);
  assert.match(engine, /this\.scene\.add\(this\.rimLight\)/, 'a light that is created and never added does nothing');
  assert.match(engine, /toneMappingExposure = TONE\.exposure/, 'the exposure comes from the module too');
});

test('the old literals are gone, so a retune cannot land in one place and not the other', () => {
  assert.doesNotMatch(engine, /toneMappingExposure = 1\.24/, 'the exposure literal is still in the engine');
  assert.doesNotMatch(
    engine,
    /new THREE\.DirectionalLight\(0xffbe7b/,
    'the sun colour literal is still in the engine'
  );
  assert.doesNotMatch(engine, /new THREE\.AmbientLight\(0xdbeafe/, 'the ambient literal is still in the engine');
});

test('the rim is not one value for two cameras', () => {
  // Zaki's note: the lobby camera is two or three metres from the hero, combat draws him 29x104 CSS
  // px on a 390-wide screen. An intensity tuned for one is wrong in the other - invisible in combat
  // or blown out in the lobby - so the two are separate values, not one scaled by a factor.
  const lobby = look.rimLightFor('lobby');
  const combat = look.rimLightFor('combat');
  assert.ok(combat.intensity > lobby.intensity, 'combat needs the stronger rim');
  assert.ok(combat.intensity > 0, 'and it has to exist');
  assert.ok(combat.intensity < look.KEY_LIGHT.intensity, 'but never as strong as the key');
  assert.ok(look.isBehindHero(combat), 'still behind the hero, where the edge is');
  assert.ok(look.isBehindHero(lobby));
  assert.notDeepEqual(combat.position, lobby.position, 'a lower, more raking angle for the small frame');
});

test('the engine applies the rim per mode, in one place', () => {
  assert.match(engine, /import \{[\s\S]{0,400}?applyRimTo[\s\S]{0,400}?\} from '\.\/renderLook';/);
  assert.match(engine, /private applyRimForMode\(mode: 'lobby' \| 'combat'\): void \{/, 'one helper, not two copies');
  assert.match(engine, /this\.mode = 'lobby';\s*this\.applyRimForMode\('lobby'\);/, 'entering the lobby sets the lobby rim');
  assert.match(engine, /this\.mode = 'combat';\s*this\.applyRimForMode\('combat'\);/, 'starting a run sets the combat rim');
});

test('the mode switch actually writes to the light', () => {
  // Zaki replaced the three assignments inside the engine's applyRimForMode with `void spec` and left
  // the call site: the suite stayed 8/8. The engine could be wired to a function that does nothing.
  // This runs the switch on a fake light and watches what lands on it.
  const fake = () => ({
    intensity: -1,
    color: { hex: null, setHex(h) { this.hex = h; } },
    position: { xyz: null, set(x, y, z) { this.xyz = [x, y, z]; } },
  });

  const combat = look.applyRimTo(fake(), 'combat');
  assert.equal(combat.intensity, look.rimLightFor('combat').intensity, 'intensity must be written, not merely intended');
  assert.deepEqual(combat.position.xyz, [...look.rimLightFor('combat').position], 'and so must the position');
  assert.equal(combat.color.hex, look.rimLightFor('combat').color, 'and the colour');

  const lobby = look.applyRimTo(fake(), 'lobby');
  assert.notEqual(combat.intensity, lobby.intensity, 'the two modes must not land on the same value');
  assert.notDeepEqual(combat.position.xyz, lobby.position.xyz, 'or the same place');

  // A fake that starts empty must come out fully written: a partial write is the same no-op in part.
  assert.ok(combat.intensity > 0 && lobby.intensity > 0);
  assert.ok(Array.isArray(combat.position.xyz) && combat.position.xyz.length === 3);
});

test('the combat rim is placed where a rim works, not merely behind', () => {
  // Zaki moved the combat rim to z -0.1: still behind the hero, still different from the lobby, so
  // isBehindHero and notDeepEqual both passed - and the light sat beside him, colouring a shoulder
  // and drawing no edge. Distance and elevation are what make it a rim.
  const combat = look.rimLightFor('combat');
  const geo = look.rimGeometry(combat);
  assert.ok(
    geo.distanceBehind >= look.RIM_MIN_DISTANCE_BEHIND,
    `the rim must sit outside the silhouette: ${geo.distanceBehind.toFixed(1)} units behind`
  );
  assert.ok(geo.elevationDeg >= look.RIM_MIN_ELEVATION_DEG, `too flat: ${geo.elevationDeg.toFixed(1)} degrees`);
  assert.ok(geo.elevationDeg <= look.RIM_MAX_ELEVATION_DEG, `too overhead: ${geo.elevationDeg.toFixed(1)} degrees`);
  assert.ok(look.rimPlacementWorks(combat), 'the shipped combat rim must pass its own rule');

  // And the rule must reject the placement that fooled the old test.
  const beside = { ...combat, position: [-5, 5.5, -0.1] };
  assert.equal(look.rimPlacementWorks(beside), false, 'a light beside the hero is not a rim');
  const overhead = { ...combat, position: [-2, 40, -20] };
  assert.equal(look.rimPlacementWorks(overhead), false, 'a light above the hero is a top light');
  const eyeLevel = { ...combat, position: [-5, 0.2, -20] };
  assert.equal(look.rimPlacementWorks(eyeLevel), false, 'a light at eye level lights the back, not the edge');
});

test('the frame cannot be scaled to black while every relation still holds', () => {
  // Zaki's note: every other assertion here is a relation between constants in the same module, so
  // multiplying the whole rig by 0.1 keeps them all true and the frame almost black. The relations are
  // not the point; the magnitudes are. These are floors, not ratios.
  assert.ok(look.KEY_LIGHT.intensity >= 1.5, `the key is ${look.KEY_LIGHT.intensity}, below the floor of 1.5`);
  const combat = look.rimLightFor('combat');
  assert.ok(combat.intensity >= 0.8, `the combat rim is ${combat.intensity}, too faint to read at 390px`);
  assert.ok(look.AMBIENT_LIGHT.intensity >= 0.4, 'ambient below 0.4 leaves the shadow side with no information');
});

test('the engine delegates the write instead of keeping a second copy', () => {
  assert.match(engine, /applyRimTo\(this\.rimLight, mode\);/, 'one writer, so a test can prove it lands');
  assert.doesNotMatch(engine, /this\.rimLight\.intensity = spec\.intensity;/, 'no second copy of the assignments');
});
