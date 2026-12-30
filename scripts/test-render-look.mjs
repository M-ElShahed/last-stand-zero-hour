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
  assert.match(engine, /import \{[\s\S]{0,400}?rimLightFor[\s\S]{0,400}?\} from '\.\/renderLook';/);
  assert.match(engine, /private applyRimForMode\(mode: 'lobby' \| 'combat'\): void \{/, 'one helper, not two copies');
  assert.match(engine, /this\.mode = 'lobby';\s*this\.applyRimForMode\('lobby'\);/, 'entering the lobby sets the lobby rim');
  assert.match(engine, /this\.mode = 'combat';\s*this\.applyRimForMode\('combat'\);/, 'starting a run sets the combat rim');
});
