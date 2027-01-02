// The punch: a kill scales the canvas and comes back to exactly 1, and it never grows into a zoom.
//
// Two of these tests read source rather than behaviour, which is a weak instrument - it is here because
// the engine cannot be constructed outside a browser. The last test is the one that earns its keep: it
// parses GameEngine.ts, so a method that ends up inside another method (valid-looking text, invalid
// program) fails here instead of in a build nobody ran.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { BOSS_KILL_PUNCH, KILL_PUNCH, PUNCH_CEILING, punchScaleAt } from '../src/game/punchFeedback.ts';

const require = createRequire(import.meta.url);
const engineSource = readFileSync(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

test('the punch is full on the first frame and exactly 1 at the end', () => {
  assert.equal(punchScaleAt(0, KILL_PUNCH.scale), KILL_PUNCH.scale);
  assert.equal(punchScaleAt(KILL_PUNCH.ms, KILL_PUNCH.scale), 1);
  assert.equal(punchScaleAt(KILL_PUNCH.ms * 5, KILL_PUNCH.scale), 1, 'and it stays at 1, not near it');
  assert.equal(punchScaleAt(-1, KILL_PUNCH.scale), KILL_PUNCH.scale, 'a negative clock is the first frame');
});

test('it only ever comes back, never overshoots', () => {
  const scales = [];
  for (let ms = 0; ms <= KILL_PUNCH.ms; ms += 1) scales.push(punchScaleAt(ms, KILL_PUNCH.scale));
  for (let i = 1; i < scales.length; i++) {
    assert.ok(scales[i] <= scales[i - 1] + 1e-12, `monotonic: ${scales[i - 1]} then ${scales[i]}`);
  }
  assert.ok(Math.max(...scales) <= KILL_PUNCH.scale + 1e-12, 'never above the peak');
  assert.ok(scales.at(-1) === 1, 'lands on exactly 1');
});

test('a kill is a flinch: the ceiling is one exported number, and both punches obey it', () => {
  // Read the policy from the module, not a copy of the number written here.
  assert.ok(Number.isFinite(PUNCH_CEILING) && PUNCH_CEILING > 0, `ceiling is a number: ${PUNCH_CEILING}`);
  assert.ok(KILL_PUNCH.scale - 1 <= PUNCH_CEILING + 1e-12, `kill punch ${KILL_PUNCH.scale} is inside the ceiling`);
  assert.ok(BOSS_KILL_PUNCH.scale - 1 <= PUNCH_CEILING + 1e-12, `boss punch ${BOSS_KILL_PUNCH.scale} is inside it`);
  assert.ok(BOSS_KILL_PUNCH.scale > KILL_PUNCH.scale, 'a boss still lands harder than a grunt');
  assert.ok(KILL_PUNCH.scale > 1, 'and a kill still moves the frame at all');
});

test('the engine starts the punch on a kill, advances it every frame, and clears the transform', () => {
  assert.match(engineSource, /this\.startPunch\(z\.type === 'boss' \? BOSS_KILL_PUNCH\.scale : KILL_PUNCH\.scale\);/,
    'the punch is started where the kill lands');
  assert.match(engineSource, /this\.updatePunch\(dt\);/, 'and advanced in the frame loop');
  assert.match(engineSource, /el\.style\.transform = '';/, 'the transform is cleared, not set to scale(1)');
  assert.doesNotMatch(engineSource, /style\.transform\s*=\s*[`'"]scale\(1/,
    'nothing writes scale(1) to the canvas and leaves it scaled');
  assert.match(engineSource, /if \(this\.punch\) \{\s*this\.punch\.elapsedMs = 0;\s*return;/,
    'a second punch refreshes the timer instead of adding amplitude');
  assert.doesNotMatch(engineSource, /this\.shakeIntensity = Math\.max\(this\.shakeIntensity, [^)]*punch/i,
    'the punch is not routed through shakeIntensity');
});

test('GameEngine.ts is a valid program, not just plausible text', () => {
  const ts = require('typescript');
  const parsed = ts.createSourceFile('GameEngine.ts', engineSource, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TS);
  const errors = parsed.parseDiagnostics ?? [];
  assert.equal(errors.length, 0, errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join(' | '));
  // And the two punch methods are members of the class, not statements inside update().
  const classes = parsed.statements.filter((s) => ts.isClassDeclaration(s));
  const members = classes.flatMap((c) => c.members.map((m) => (m.name && ts.isIdentifier(m.name) ? m.name.text : '')));
  assert.ok(members.includes('startPunch') && members.includes('updatePunch'),
    'startPunch and updatePunch are class members');
});
