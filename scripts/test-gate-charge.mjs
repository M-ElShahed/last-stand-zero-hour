import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

/**
 * The gate pips, and the one thing they exist for: a player can count what is left without reading
 * a number.
 *
 * Mahmoud's report, in his words: the red and green gates gave no clear indication of how many hits
 * remained before they changed, and a number was not required - any visual tell would do. The panel
 * had been printing a percentage that moved by fractions, which is unreadable in the middle of a
 * fight: you have to remember the last value and subtract while being shot at.
 *
 * So the test is about counting, not about drawing: the pips must exist before the first shot, fill
 * one at a time as pulls land, and be gone exactly when the gate flips. It also checks that the
 * engine records where the gate started - without that the pips cannot know what they are measuring
 * from, which is the wiring failure this repo keeps producing.
 */

async function loadTs(relPath) {
  const source = await readFile(new URL(relPath, import.meta.url), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleSpecifier ? undefined : undefined },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

// Line endings are normalised before anything is matched. A checkout on Windows has CRLF, and a
// regex written with \n against CRLF text fails for a reason that has nothing to do with the code -
// it took a Windows run to find that, which is one run too many.
const readSource = async (relPath) =>
  (await readFile(new URL(relPath, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');

const charge = await loadTs('../src/game/gateCharge.ts');
const engine = await readSource('../src/game/GameEngine.ts');
const types = await readSource('../src/game/engine/entityTypes.ts');

test('a -15 gate with a 5 step takes three pulls, so it draws three pips', () => {
  assert.equal(charge.gatePullsTotal(-15, 5), 3);
  assert.equal(charge.gatePipCount(-15, 5), 3);
});

test('a squad gate of -2 with a step of 1 takes two pulls', () => {
  assert.equal(charge.gatePullsTotal(-2, 1), 2);
  assert.equal(charge.gatePipCount(-2, 1), 2);
});

test('the pips are capped at both ends so no gate draws a comb or a sliver', () => {
  assert.equal(charge.gatePipCount(-200, 1), charge.GATE_PIPS_MAX);
  assert.equal(charge.gatePipCount(-1, 1), 1);
  assert.equal(charge.gatePipCount(0, 5), charge.GATE_PIPS_MIN, 'a gate already at zero still draws one');
});

test('a fresh gate shows every pip empty and every pull fills one', () => {
  // -15, step 5: after 1 pull the value is -10, after 2 it is -5, after 3 it has flipped.
  assert.equal(charge.gatePipsFilled(-15, -15, 5), 0);
  assert.equal(charge.gatePipsFilled(-15, -10, 5), 1);
  assert.equal(charge.gatePipsFilled(-15, -5, 5), 2);
  assert.equal(charge.gatePipsFilled(-15, 0, 5), 3);
  assert.equal(charge.gatePipsRemaining(-15, -10, 5), 2, 'two pulls left is what the player counts');
});

test('a positive gate is measured the same way, toward its flip', () => {
  // A medkit starts at +18 and flips when it crosses zero; the pips count down to that.
  assert.equal(charge.gatePipsFilled(18, 18, 5), 0);
  assert.equal(charge.gateChargeProgress(18, 9), 0.5);
  assert.ok(charge.gatePipsFilled(18, 9, 5) >= 2);
  assert.equal(charge.gateAtFlipPoint(18, 0), true);
  assert.equal(charge.gateAtFlipPoint(18, 9), false);
});

test('progress is clamped, so a gate that overshoots does not draw a fourth pip on a three-pip bar', () => {
  assert.equal(charge.gateChargeProgress(-15, -40), 0, 'a gate that moved the wrong way is empty');
  assert.equal(charge.gateChargeProgress(-15, 5), 1, 'overshoot is still full');
  assert.equal(charge.gatePipsFilled(-15, 5, 5), 3);
  assert.equal(charge.gateChargeProgress(Number.NaN, 0), 0);
});

test('the engine records where the gate started, or the pips measure nothing', () => {
  assert.match(types, /chargeStart: number;/, 'the entity has to carry the start value');
  assert.match(
    engine,
    /      kind,\n      value: initVal,\n      chargeStart: initVal,/,
    'createGate must record the value it created the gate with'
  );
});

test('the panel draws the pips, and redraws them when the charge lands', () => {
  assert.match(
    engine,
    /const pips = gatePipCount\(gate\.chargeStart, gate\.step\);/,
    'the pip count comes from the tested module'
  );
  assert.match(engine, /const filled = gatePipsFilled\(gate\.chargeStart, gate\.value, gate\.step\);/, 'and so does the fill');
  assert.match(engine, /for \(let i = 0; i < pips; i \+= 1\) \{/, 'one pip per pull is drawn');
  assert.match(
    engine,
    /if \(hit\.charge > 0\) \{\s*g\.value = hit\.value;\s*g\.pulse = 1\.0;\s*this\.redrawGateCanvas\(g\);/,
    'a hit that lands charge must redraw the panel, or the pips freeze'
  );
});

test('the pips are readable at 390: tall, spaced, off the border, and countable when full', () => {
  // Zaki measured the first version on the gate canvas: a 7px strip against the panel edge. "Some
  // lit" against "all lit" survived that size; "how many" did not, and when the gate flipped the gaps
  // closed up and the row became one white bar - at exactly the moment the count matters most.
  assert.match(engine, /const pipH = 16;/, 'pips are taller than the 12px strip that was too thin');
  assert.match(engine, /const pipGap = 10;/, 'and further apart than 6px');
  assert.match(engine, /const pipY = lockBarVisible \? 140 : 150;/, 'the row sits off the bottom border');
  assert.doesNotMatch(engine, /const pipY = lockBarVisible \? 146 : 164;/, 'the old position against the border is gone');
  // Every pip keeps a dark edge, lit or not, so the full state still reads as separate pips.
  assert.match(engine, /ctx\.strokeStyle = lit \? 'rgba\(2, 6, 23, 0\.9\)' : 'rgba\(248, 250, 252, 0\.45\)';/);
  assert.doesNotMatch(engine, /#ffffff' : '#fbbf24'/, 'white-on-light was the least readable state in the row');
});

test('the big label is drawn once, with no shadow doubling it', () => {
  // The gate in Zaki's frame showed -10% twice, one faint behind the other: an 8px shadow under a
  // 48px label. The dark outline carries the contrast; the shadow only drew a second number.
  assert.match(engine, /ctx\.shadowColor = 'transparent';\s*ctx\.shadowBlur = 0;/, 'no shadow behind the label');
  const draws = (engine.match(/ctx\.fillText\(bigText/g) ?? []).length;
  assert.equal(draws, 1, 'the big number is filled exactly once');
});
