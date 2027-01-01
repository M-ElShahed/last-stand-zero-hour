import test from 'node:test';
import assert from 'node:assert/strict';

const {
  ENDLESS_AFK_SEC,
  ENDLESS_MAIN_BOSS_SEC,
  ENDLESS_MINI_BOSS_SEC,
  ENDLESS_WAVE_SEC,
  advanceRunClock,
  bossEventsBetween,
  bossMarkLabel,
  endlessClockAt,
  formatClock,
  isIdle,
  simulationDt,
} = await import('../src/game/endlessClock.ts');

/**
 * The cadence is the rule the player feels, so the test states it in seconds and fails if the
 * numbers move. A comment saying "mini-boss every 120s" survives a change of the constant; this
 * does not.
 */
test('the boss cadence is 120s for a mini-boss and 300s for a main boss', () => {
  assert.equal(ENDLESS_MINI_BOSS_SEC, 120, 'a mini-boss is due every 120 seconds');
  assert.equal(ENDLESS_MAIN_BOSS_SEC, 300, 'a main boss is due every 300 seconds');
  assert.equal(ENDLESS_WAVE_SEC, 20, 'a wave lasts 20 seconds');
});

test('bosses fall due on the cadence, and a main boss replaces a mini-boss on the same second', () => {
  const first = bossEventsBetween(0, 130);
  assert.deepEqual(
    first.map((e) => [e.at, e.kind]),
    [[120, 'mini']],
    'the first boss is the mini-boss at 120s'
  );

  const toMain = bossEventsBetween(0, 300);
  assert.deepEqual(
    toMain.map((e) => [e.at, e.kind]),
    [[120, 'mini'], [240, 'mini'], [300, 'main']],
    'main boss at 300s, no mini-boss doubled on top of it'
  );

  const sixHundred = bossEventsBetween(470, 600);
  assert.deepEqual(
    sixHundred.map((e) => [e.at, e.kind, e.mark]),
    [[480, 'mini', 4], [600, 'main', 2]],
    '600s is a main boss (Mk II), not two bosses at once'
  );

  const none = bossEventsBetween(300, 300);
  assert.deepEqual(none, [], 'an empty window produces nothing');
});

test('the clock reports the wave, the countdown and the mark a HUD needs', () => {
  assert.equal(endlessClockAt(0).wave, 1, 'a run starts on wave 1');
  assert.equal(endlessClockAt(19.9).wave, 1, 'the wave turns over at 20s, not before');
  assert.equal(endlessClockAt(20).wave, 2, '20s is wave 2');

  const early = endlessClockAt(100);
  assert.equal(early.nextBossInSec, 20, 'at 100s the mini-boss is 20s away');
  assert.equal(early.nextBossKind, 'mini');

  const afterMain = endlessClockAt(310);
  assert.equal(afterMain.nextBossInSec, 50, 'after the 300s main boss the next boss is the 360s mini-boss');
  assert.equal(afterMain.nextMainBossMark, 2, 'the second main boss is next');

  assert.equal(endlessClockAt(0).clock, '00:00');
  assert.equal(endlessClockAt(65).clock, '01:05');
  assert.equal(endlessClockAt(600).clock, '10:00');
  assert.equal(formatClock(-5), '00:00', 'a negative clock reads as zero');
});

test('main boss marks read as roman numerals', () => {
  assert.equal(bossMarkLabel(1), 'I');
  assert.equal(bossMarkLabel(2), 'II');
  assert.equal(bossMarkLabel(4), 'IV');
  assert.equal(bossMarkLabel(9), 'IX');
  assert.equal(bossMarkLabel(0), 'I', 'a missing mark reads as the first one');
});

/**
 * Pause is the one place where a clock can quietly cheat a player: if pausing banks time and
 * resuming spends it, someone who pauses for a minute comes back to a wave they never fought.
 */
test('a pause banks nothing, so resuming cannot hand a player a wave they did not fight', () => {
  let elapsed = 95;
  const before = endlessClockAt(elapsed).wave;
  // sixty seconds of pause, one frame at a time
  for (let i = 0; i < 60; i++) elapsed = advanceRunClock(elapsed, 1, { paused: true, idle: false });
  assert.equal(elapsed, 95, 'a paused run does not advance');
  assert.equal(endlessClockAt(elapsed).wave, before, 'and the wave is exactly where it was');

  // resuming advances again
  elapsed = advanceRunClock(elapsed, 1, { paused: false, idle: false });
  assert.equal(elapsed, 96, 'resuming advances by one second, not by the paused minute');
});

test('an idle player stops the Endless clock instead of escalating them into a boss', () => {
  assert.equal(isIdle(ENDLESS_AFK_SEC - 0.1), false, 'just under the threshold is not idle');
  assert.equal(isIdle(ENDLESS_AFK_SEC), true, 'at the threshold the player counts as idle');
  const elapsed = advanceRunClock(118, 1, { paused: false, idle: true });
  assert.equal(elapsed, 118, 'no time accrues while idle');
  assert.equal(bossEventsBetween(118, 119).length, 0, 'so no boss is pulled forward');
});

/**
 * The engine spawns bosses from the window between the previous frame and this one. A frozen clock
 * must produce an empty window even when it sits exactly on a cadence multiple - otherwise a boss
 * spawns every frame, which is what happened when the window was computed from the frame delta.
 */
test('a frozen clock on a cadence boundary produces no boss events, frame after frame', () => {
  let prev = 300; // exactly a main-boss second
  let fired = 0;
  for (let frame = 0; frame < 300; frame++) {
    const now = advanceRunClock(prev, 1 / 60, { paused: false, idle: true });
    fired += bossEventsBetween(prev, now).length;
    prev = now;
  }
  assert.equal(prev, 300, 'the clock did not advance while idle');
  assert.equal(fired, 0, 'a frozen clock must not re-fire the boss on every frame');
});

/**
 * The bug this closes, stated as the rule it broke: the clock stopped for a quiet player and nothing
 * else did. Kills kept landing, gold kept being paid, HP kept falling, the combo kept climbing, and the
 * wave never moved - a player who put the phone down was paid for it, at wave one, for as long as they
 * stayed alive.
 */
test('an idle Endless frame advances the simulation by nothing at all', () => {
  assert.equal(simulationDt(1 / 60, { runMode: 'endless', idle: true }), 0);
  assert.equal(simulationDt(0.25, { runMode: 'endless', idle: true }), 0);
});

test('a playing Endless frame advances by the frame, and a campaign frame ignores idling', () => {
  assert.equal(simulationDt(1 / 60, { runMode: 'endless', idle: false }), 1 / 60);
  // Campaign stages end on their timer, so an idle campaign player is still escalated by it.
  assert.equal(simulationDt(1 / 60, { runMode: 'campaign', idle: true }), 1 / 60);
});

test('a negative frame cannot run the simulation backwards', () => {
  assert.equal(simulationDt(-1, { runMode: 'endless', idle: false }), 0);
});

/**
 * The wiring, because the defect was wiring: the gate existed and one system read it. A test on
 * `simulationDt` alone passes with the engine still handing `updateCombat` the raw frame time.
 */
test('the engine gates the frame before anything consumes it, and hands the gate to the whole simulation', async () => {
  const { readSource } = await import('./lib-repo-source.mjs');
  const engine = await readSource('src/game/GameEngine.ts');
  const loop = engine.slice(engine.indexOf('let dt = rawDt;'), engine.indexOf('this.updateCombat('));
  assert.ok(loop.length > 0, 'the frame loop moved; this test no longer knows where to look');
  assert.match(loop, /const simDt = simulationDt\(dt, \{ runMode: this\.runMode, idle: this\.idleNow \}\)/, 'the frame is not gated');
  assert.match(loop, /this\.elapsed \+= simDt;/, 'the run clock still advances on the ungated frame');
  assert.match(engine, /this\.updateCombat\(simDt\);/, 'updateCombat still receives the raw frame');
  assert.doesNotMatch(engine, /this\.updateCombat\(dt\);/, 'a raw-frame call to updateCombat is back');
  // One answer, not two: the idle decision is made once and read, never recomputed downstream.
  assert.equal((engine.match(/isIdle\(this\.runTime - this\.lastInputAt\)/g) || []).length, 1, 'idle is computed in more than one place');
});

/**
 * The freeze stops the whole run now, so calling a playing player idle costs them the game and not just
 * the clock. Neither of these players moves a finger across the canvas: one holds a lane, one only taps
 * the skill buttons, which sit in the HUD and never reach the canvas's pointer handlers.
 */
test('a held finger and the skill buttons both count as playing', async () => {
  const { readSource } = await import('./lib-repo-source.mjs');
  const engine = await readSource('src/game/GameEngine.ts');
  const held = engine.indexOf('if (this.dragging) this.lastInputAt = this.runTime;');
  assert.ok(held > 0, 'a finger resting on the screen reads as idle');
  assert.ok(held < engine.indexOf('this.idleNow =\n'), 'the held finger has to count before idle is decided');
  for (const action of ['reloadWeapon', 'triggerUltimate', 'throwGrenade']) {
    const start = engine.indexOf(`public ${action}(): void {`);
    assert.ok(start > 0, `${action} moved; this test no longer knows where to look`);
    const body = engine.slice(start, start + 260);
    assert.match(body, /this\.lastInputAt = this\.runTime;/, `${action} does not count as input`);
  }
});

test('lifting one of two fingers hands the drag over instead of ending it', async () => {
  const { readSource } = await import('./lib-repo-source.mjs');
  const engine = await readSource('src/game/GameEngine.ts');

  // The Endless idle gate reads `dragging`. A single boolean is disarmed by a second finger leaving,
  // which freezes the whole run under a player who is still touching the screen.
  assert.match(
    engine,
    /private readonly pointersDown = new Map<number, number>\(\)/,
    'dragging is a single flag again; a second finger lifting will disarm a live drag'
  );

  const upStart = engine.indexOf('const onPointerUp = (e: PointerEvent) => {');
  assert.ok(upStart > 0, 'onPointerUp moved; this test no longer knows where to look');
  const upBody = engine.slice(upStart, upStart + 900);
  assert.match(upBody, /this\.pointersDown\.delete\(e\.pointerId\)/, 'pointerup does not remove the pointer that lifted');
  assert.match(
    upBody,
    /this\.pointersDown\.keys\(\)\.next\(\)/,
    'pointerup ends the drag instead of handing it to a finger that is still down'
  );

  // Neither of these delivers a pointerup, so a drag held across them would never end.
  assert.ok(
    engine.includes("window.addEventListener('blur', releaseAllPointers)"),
    'a window that loses focus mid-drag leaves the pointer down for ever'
  );
  assert.ok(
    engine.includes("document.addEventListener('visibilitychange', onVisibilityChange)"),
    'a hidden tab never delivers pointerup'
  );
});

test('a pointer left over from a previous run cannot keep the gate open', async () => {
  const { readSource } = await import('./lib-repo-source.mjs');
  const engine = await readSource('src/game/GameEngine.ts');

  // A run can end with a finger down, and the listeners go with the run. An id left in the set would
  // make the next run start with `dragging` true and no finger, and the gate would never close.
  const start = engine.indexOf('public startRun(params: {');
  assert.ok(start > 0, 'startRun moved; this test no longer knows where to look');
  assert.match(engine.slice(start, start + 4000), /this\.forgetPointers\?\.\(\)/, 'a new run does not reset the pointer state');

  const end = engine.indexOf('this.runEnded = true;');
  assert.ok(end > 0, 'the run end moved; this test no longer knows where to look');
  assert.match(engine.slice(end, end + 120), /this\.forgetPointers\?\.\(\)/, 'a finished run does not reset the pointer state');

  // Only a pointer this engine dropped may come back from movement. A finger sliding off a HUD button
  // must not be adopted as a drag and steer the player.
  const move = engine.indexOf('const onPointerMove = (e: PointerEvent) => {');
  assert.ok(move > 0, 'onPointerMove moved');
  assert.match(engine.slice(move, move + 700), /!this\.droppedPointers\.has\(e\.pointerId\)/, 'any finger moving can be adopted as a drag');
});

/**
 * The thumb on the skill buttons. A press there must never take the steering role, and a press on the
 * road must. That is a property of where the listener is bound: `bindInputs` binds pointerdown to the
 * renderer's canvas, which is a sibling of the HUD, so a button press never enters `pointersDown` and
 * the handover can only ever pick a finger that went down on the road. This test guards the binding,
 * because moving it to `window` would quietly make every HUD press a steering finger.
 */
test('a finger on a HUD control cannot inherit the steering role, and a finger on the road can', async () => {
  const { readSource } = await import('./lib-repo-source.mjs');
  const engine = await readSource('src/game/GameEngine.ts');
  const bind = engine.slice(engine.indexOf('private bindInputs(): void {'), engine.indexOf('this.cleanupListeners = () => {'));
  assert.ok(bind.length > 0, 'bindInputs moved; this test no longer knows where to look');
  assert.match(bind, /const dom = this\.renderer\.domElement;/, 'the input surface is no longer the canvas');
  assert.match(bind, /dom\.addEventListener\('pointerdown', onPointerDown\);/, 'pointerdown is not bound to the canvas');
  assert.doesNotMatch(bind, /window\.addEventListener\('pointerdown'/, 'pointerdown on window would let a HUD press steer');
  assert.doesNotMatch(bind, /document\.addEventListener\('pointerdown'/, 'pointerdown on document would let a HUD press steer');
  // The only two places a pointer may enter the set: its own pointerdown on the canvas, or a pointer
  // this engine dropped coming back from its own movement.
  // Every write to the set lives in one of the two handlers: the press on the road, or a move that
  // re-adopts a pointer this engine itself dropped. Nothing else may put a finger into it.
  const down = engine.slice(engine.indexOf('const onPointerDown = (e: PointerEvent) => {'), engine.indexOf('const onPointerMove = (e: PointerEvent) => {'));
  const move = engine.slice(engine.indexOf('const onPointerMove = (e: PointerEvent) => {'), engine.indexOf('const onPointerUp = (e: PointerEvent) => {'));
  const writes = (engine.match(/this\.pointersDown\.set\(/g) || []).length;
  const inHandlers = (down.match(/this\.pointersDown\.set\(/g) || []).length + (move.match(/this\.pointersDown\.set\(/g) || []).length;
  assert.equal(writes, inHandlers, 'a pointer enters the set from somewhere other than the two handlers');
  assert.match(down, /this\.pointersDown\.set\(e\.pointerId, e\.clientX\);/, 'pointerdown no longer registers the finger');
  assert.match(engine, /if \(e\.buttons === 0 \|\| !this\.droppedPointers\.has\(e\.pointerId\)\) return;/, 'the movement path no longer refuses a pointer the engine never dropped');
  // Movement arrives on window, so a thumb resting on a skill button moves too. It must not enter the
  // set, or the handover picks it as the next steering finger. Measured before the fix: a real touch on
  // the grenade button entered the set on its first move and took the steering role when the road
  // finger lifted (dragPointerId 4 -> 5, pointersDown [5]).
  assert.match(move, /this\.pointersDown\.has\(e\.pointerId\) \|\|/, 'a moving finger enters the set without having gone down on the road');
  assert.match(move, /\(e\.buttons !== 0 && this\.droppedPointers\.has\(e\.pointerId\)\)/, 'a dropped pointer cannot come back while another finger is down');
});
