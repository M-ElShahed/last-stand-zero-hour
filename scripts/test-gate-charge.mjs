import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { codeOnly, readSource, repoPath } from './lib-repo-source.mjs';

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
  const source = await readSource(relPath);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleSpecifier ? undefined : undefined },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

// Line endings are normalised before anything is matched. A checkout on Windows has CRLF, and a
// regex written with \n against CRLF text fails for a reason that has nothing to do with the code -
// it took a Windows run to find that, which is one run too many.

const charge = await loadTs('../src/game/gateCharge.ts');
const engine = await readSource('src/game/GameEngine.ts');
const types = await readSource('src/game/engine/entityTypes.ts');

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

test('the panel draws the bar from the charge, and redraws it when charge lands', () => {
  // Zaki's diagnosis: the pips counted pulls against `distance / step`, but the charge one pull delivers
  // depends on the weapon's fire rate, so an M4 needed eleven pulls where the bar drew three pips. The
  // bar is the charge now, which is the only version that cannot disagree with what the player did.
  assert.match(engine, /const target = gateChargeFill\(gate\.chargeStart, gate\.value, ceiling\);/, 'the bar does not come from the charge');
  assert.match(engine, /const barWidth = canvas\.width - barLeft - \(card \? 18 : 28\);/, 'the bar has a drawn width');
  assert.match(engine, /ctx\.fillRect\(barLeft, barTop, filledWidth, barHeight\);/, 'nothing fills the bar');
  assert.match(
    engine,
    /if \(hit\.charge > 0\) \{\s*g\.value = hit\.value;[\s\S]{0,400}?this\.redrawGateCanvas\(g\);/,
    'a hit that lands charge must redraw the panel, or the bar freezes'
  );
});

test('the bar sits off the bottom border and is tall enough to read at 390', () => {
  assert.match(engine, /const barTop = lockBarVisible \? 131 : 139;/, 'the bar sits off the bottom border');
  assert.match(engine, /const barHeight = lockBarVisible \? 20 : 26;/, 'and stays as tall on the road as it was on the old panel');
  assert.match(engine, /ctx\.strokeStyle = 'rgba\(248, 250, 252, 0\.55\)';/, 'the bar keeps a visible edge');
});

test('the big label is drawn once, with no shadow doubling it', () => {
  // The gate in Zaki's frame showed -10% twice, one faint behind the other: an 8px shadow under a
  // 48px label. The dark outline carries the contrast; the shadow only drew a second number.
  const sign = engine.slice(engine.indexOf('private redrawGateCanvas('), engine.indexOf('private createBarrel('));
  assert.ok(sign.length > 1000, 'the sign painter moved');
  assert.doesNotMatch(sign, /shadowBlur|shadowColor/, 'no shadow behind the label');
  const draws = (engine.match(/ctx\.fillText\(headline/g) ?? []).length;
  assert.equal(draws, 1, 'the big number is filled exactly once');
});

/**
 * Zaki's diagnosis: the bar counted pips per pull, but the charge a pull delivers depends on the
 * weapon's fire rate, so the pips were drawn against a pull count that was not the one the player
 * would experience. The fill is the charge now, so it cannot disagree with it.
 */
test('the bar is the charge, not a count of pulls', () => {
  const gate = charge.gateChargeFill(-15, -15);
  assert.equal(gate, 0, 'a gate that has not been shot reads empty');
  assert.equal(charge.gateChargeFill(-15, -7.5), 0.5, 'half the charge is half the bar');
  assert.equal(charge.gateChargeFill(-15, 0), 1, 'zero is the flip point, which is full');
  assert.equal(charge.gateChargeFill(-15, 3), 1, 'past the flip point it stays full');
  assert.equal(charge.gateChargeFill(18, 9), 0.5, 'and it works for a gate that starts above zero');
});

test('the fill moves in steps small enough to read as movement', () => {
  // An M4 delivers 1.29 of charge per pull against a step of 5, so a pip-per-pull bar moved once every
  // four shots. The continuous fill moves on every shot, which is the whole point.
  const before = charge.gateChargeFill(-15, -13.71);
  const after = charge.gateChargeFill(-15, -12.42);
  assert.ok(after > before, 'one pull must move the bar');
  assert.ok(after - before < 0.15, 'and not by so much that it reads as a jump');
});

test('the easing lands exactly instead of creeping', () => {
  let shown = 0;
  const target = 1;
  for (let i = 0; i < 200; i += 1) shown = charge.gateChargeEase(shown, target, 1 / 60);
  assert.equal(shown, target, 'the animation must terminate on the value, or it repaints forever');
  assert.ok(charge.gateChargeEase(0, 1, 1 / 60) > 0 && charge.gateChargeEase(0, 1, 1 / 60) < 0.2, 'and start gently');
  assert.equal(charge.gateChargeEase(0.4, 0.4, 1 / 60), 0.4, 'a settled bar does not move');
});

test('the panel draws the fill and no longer draws pips', async () => {
  const rig = codeOnly(await readSource('src/game/GameEngine.ts'));
  assert.match(rig, /gateChargeFill\(gate\.chargeStart, gate\.value, ceiling\)/, 'the bar is not drawn from the charge');
  assert.match(rig, /gateChargeEase\(shown, chargeTarget, dt\)/, 'the fill does not ease');
  assert.doesNotMatch(rig, /gatePipCount\(/, 'the pip count is still being drawn');
});

test('the bar starts where the gate starts, so the first hit eases instead of snapping', async () => {
  const rig = codeOnly(await readSource('src/game/GameEngine.ts'));
  assert.match(rig, /gate\.displayCharge = 0;/, 'a gate is created without a drawn value, so the first hit has nothing to ease from');
});

test('the pulls-left counter uses the weapon, not the step', () => {
  // Zaki measured the real pull charges: an M4 adds 0.13 per pull against a -15 gate, a Vector-X 0.075,
  // an M870 and an M24 about 5. The counter must say 116, 200, 3 and 3 - not "3" for all of them.
  assert.equal(charge.gatePullsRemaining(-15, 0.13), 116);
  assert.equal(charge.gatePullsRemaining(-15, 0.075), 200);
  assert.equal(charge.gatePullsRemaining(-15, 5), 3);
  assert.equal(charge.gatePullsRemaining(-0.05, 5), 1, 'a gate one pull from flipping says one, not zero');
  assert.equal(charge.gatePullsRemaining(0, 5), 0, 'a gate at the flip point has no pulls left');
  assert.equal(charge.gatePullsRemaining(-15, 0), 0, 'with no pull charge known, say nothing rather than a false number');
});

test('the panel draws the counter and takes the pull charge from the hit', async () => {
  const rig = codeOnly(await readSource('src/game/GameEngine.ts'));
  assert.match(rig, /gatePullsRemaining\(gate\.value, gate\.pullCharge \?\? 0, /, 'the counter does not come from the pull charge');
  assert.match(rig, /g\.pullCharge = hit\.charge \* Math\.max\(1, b\.pellets \|\| 1\)/, 'the pull charge is not recovered from the hit');
});

test('a heal gate fills toward its ceiling instead of reading empty forever', () => {
  // Zaki's correction: the ratio divided by (0 - start), which for a gate that starts positive sent it
  // backwards - a heal gate read as empty for the whole of its charge. Its target is the ceiling.
  assert.equal(charge.gateChargeFill(18, 18, 30), 0, 'a fresh heal gate starts empty');
  assert.equal(charge.gateChargeFill(18, 24, 30), 0.5, 'halfway to the ceiling is half a bar');
  assert.equal(charge.gateChargeFill(18, 30, 30), 1, 'the ceiling is full');
  assert.equal(charge.gateChargeFill(-15, -7.5, 30), 0.5, 'and a negative gate still fills toward zero');
  assert.equal(charge.gatePullsRemaining(18, 1, 30), 12, 'a heal gate counts toward its ceiling too');
  assert.equal(charge.gatePullsRemaining(18, 1), 0, 'without a ceiling it says nothing rather than a wrong number');
});
