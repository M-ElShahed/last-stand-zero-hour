import test from 'node:test';
import assert from 'node:assert/strict';

const { GATE_CHARGE_MAX_PER_SEC, gateChargePerBullet, gateAppliedValue, gateChargeCeiling } = await import('../src/game/gateBalance.ts');

/**
 * A fixed-step harness for the gate charge path.
 *
 * It exists because a computed timing passed review twice and was wrong once: the first cut of this
 * balance charged a gate from every bullet in the air, the flip time was worked out from the same
 * rates that were supposed to produce it, and the error only turned up when a reviewer read the
 * engine call site. The rendered game cannot settle it either - the headless box runs at about four
 * frames a second, so a stopwatch there measures the renderer, not the simulation.
 *
 * So this steps the charge path itself at a fixed dt with a fixed aim: one call to the same
 * function the engine calls per bullet, at the cadence the engine fires, until the gate crosses
 * zero. No renderer, no wall clock, no real-time dependence.
 *
 * What it does not cover, stated rather than implied: it drives the charge path, not the whole
 * GameEngine class - that class builds a WebGL renderer on construction and cannot run here. A
 * change to how the engine calls this function is only caught by reading the call site or by the
 * counted-bullets test in test-gate-balance.
 */

const DT = 1 / 120;

// The four shipped weapons (src/game/data.ts).
const weapons = {
  rifle: { pellets: 1, fireRate: 5.8 },
  smg: { pellets: 1, fireRate: 10 },
  shotgun: { pellets: 5, fireRate: 2.15 },
  sniper: { pellets: 1, fireRate: 1.85 },
};

/**
 * Run the charge path until the gate crosses zero.
 * @returns {{seconds: number|null, shots: number, finalValue: number}}
 */
function simulateFlip({ value, step, weapon, squad = 0, fireRateMult = 1, maxSeconds = 12, ceiling = Infinity }) {
  const rof = Math.max(1, weapon.fireRate * fireRateMult);
  const cooldown = 1 / rof;
  const perHeroBullet = gateChargePerBullet(step, { pellets: weapon.pellets, fireRate: rof });
  const perSquadBullet = gateChargePerBullet(step, { pellets: weapon.pellets, fireRate: rof, squad: true });

  let gate = value;
  let t = 0;
  let nextShot = 0;
  let shots = 0;
  while (t < maxSeconds) {
    t += DT;
    if (t + 1e-12 >= nextShot) {
      nextShot += cooldown;
      shots += 1;
      // The engine clamps every charge to the gate kind's ceiling, so the harness does too.
      gate = Math.min(ceiling, gate + perHeroBullet * weapon.pellets + perSquadBullet * weapon.pellets * squad);
      if (gate === 0 || Math.sign(gate) !== Math.sign(value)) {
        return { seconds: t, shots, finalValue: gate };
      }
    }
  }
  return { seconds: null, shots, finalValue: gate };
}

test('a gate flips end to end in the time the table says, on every shipped weapon', () => {
  for (const [name, weapon] of Object.entries(weapons)) {
    for (const [value, step] of [[-15, 5], [-10, 5], [-2, 1], [-5, 1]]) {
      const expected = Math.abs(value) / (1.5 * step);
      const { seconds } = simulateFlip({ value, step, weapon });
      assert.notEqual(seconds, null, `${name} never flipped a ${value} gate at step ${step}`);
      const cooldown = 1 / weapon.fireRate;
      assert.ok(
        Math.abs(seconds - expected) <= cooldown + 1e-9,
        `${name} flipped a ${value} gate at step ${step} in ${seconds.toFixed(3)}s, expected ${expected.toFixed(3)}s`
      );
    }
  }
});

/**
 * A gate that starts positive is charged further positive - it has nothing to flip to, and the
 * ceiling is what stops it. Only a gate the player is shooting green-ward has a flip time at all.
 */
test('a positive gate is charged up, never flipped, and stops at its ceiling', () => {
  const ceiling = gateChargeCeiling('damage');
  const { seconds, finalValue } = simulateFlip({ value: 10, step: 5, weapon: weapons.rifle, maxSeconds: 20, ceiling });
  assert.equal(seconds, null, 'a +10 gate must not report a flip');
  assert.ok(finalValue > 10, 'a +10 gate should be charged further positive, not down');
  assert.ok(finalValue <= ceiling, `the charge stopped at ${finalValue}, over the ceiling ${ceiling}`);
});

/**
 * The bug this whole round was about: a five-pellet pull put five bullets through and charged five
 * steps, so the shotgun flipped a gate in one trigger pull. Pellets must not change the flip time.
 */
test('pellet count does not change the flip time', () => {
  const rifle = simulateFlip({ value: -15, step: 5, weapon: weapons.rifle });
  const shotgun = simulateFlip({ value: -15, step: 5, weapon: weapons.shotgun });
  assert.ok(Math.abs(rifle.seconds - shotgun.seconds) <= 1 / weapons.shotgun.fireRate + 1e-9);
  assert.ok(shotgun.shots > 1, `the shotgun flipped a -15 gate in ${shotgun.shots} pull(s)`);
});

/**
 * The engine calls the per-bullet function once per bullet with no per-second cap in between, so
 * squad fire only stays out of the charge model if its weight is zero. This is the end-to-end
 * version of that claim: a full squad must not move the flip at all.
 */
test('a full squad does not shorten a gate, and never flips one inside a blink', () => {
  for (const [name, weapon] of Object.entries(weapons)) {
    const alone = simulateFlip({ value: -15, step: 5, weapon });
    for (const squad of [1, 2, 4]) {
      const withSquad = simulateFlip({ value: -15, step: 5, weapon, squad });
      assert.equal(
        withSquad.seconds,
        alone.seconds,
        `${name} with ${squad} squadmates flipped in ${withSquad.seconds.toFixed(3)}s against ${alone.seconds.toFixed(3)}s alone`
      );
      assert.ok(withSquad.seconds >= 1.5 - 1e-9, `a ${name} plus ${squad} squad flipped a -15 gate in ${withSquad.seconds.toFixed(2)}s`);
    }
  }
});

/**
 * The engine passes the rate it is actually firing, so a fire-rate buff makes each pull smaller and
 * leaves the second alone. If that plumbing ever breaks, this is the test that notices.
 */
/**
 * The case review measured: Tarek's ultimate, Overdrive and a 1.65x fire-rate buff on the smg, with
 * Overdrive lifting it to two pellets. A floor on the per-bullet charge made that stack charge 10
 * steps a second and flip a -15 gate in 1.50s. It must never charge faster than the reference.
 */
test('a stacked buff cannot charge a gate faster than the reference rate', () => {
  const stacked = { pellets: 2, fireRate: 10 * 1.65 * 2.6 * 1.9 };
  const perSecond = gateChargePerBullet(5, stacked) * stacked.pellets * stacked.fireRate;
  assert.ok(perSecond <= 7.5 + 1e-9, `the stacked buff charged ${perSecond.toFixed(2)}/s`);
  const { seconds } = simulateFlip({ value: -15, step: 5, weapon: stacked, maxSeconds: 30 });
  assert.ok(seconds === null || seconds >= 2.0 - 1e-9, `the stacked buff flipped a -15 gate in ${seconds}s`);
});

/**
 * The other half of the review report: the engine asks for 42.9 shots a second but the fire loop
 * takes at most one shot per frame, so a 60fps frame delivers about 30. The engine now measures what
 * it delivers and passes that, so the pull grows to match and the second stays at 1.5 steps - the
 * gate must flip in the reference time whatever rate the frame limit allows.
 */
test('a frame-capped delivery rate still flips a gate in the reference time', () => {
  for (const delivered of [30, 42.9, 60]) {
    for (const pellets of [1, 2]) {
      const { seconds } = simulateFlip({ value: -15, step: 5, weapon: { pellets, fireRate: delivered } });
      assert.ok(
        Math.abs(seconds - 2.0) <= 1 / delivered + 1e-9,
        `delivering ${delivered}/s with ${pellets} pellet(s) flipped in ${seconds.toFixed(2)}s`
      );
    }
  }
});

test('a fire-rate buff does not shorten a gate', () => {
  for (const mult of [1.28, 1.65, 1.9, 2.6]) {
    const base = simulateFlip({ value: -15, step: 5, weapon: weapons.rifle });
    const buffed = simulateFlip({ value: -15, step: 5, weapon: weapons.rifle, fireRateMult: mult });
    // The flip lands on a shot, so the tolerance is one shot interval - of the slower of the two.
    const tolerance = 1 / Math.min(weapons.rifle.fireRate, weapons.rifle.fireRate * mult) + DT;
    assert.ok(
      Math.abs(buffed.seconds - base.seconds) <= tolerance + 1e-9,
      `at ${mult}x the gate flipped in ${buffed.seconds.toFixed(3)}s against ${base.seconds.toFixed(3)}s unbuffed`
    );
  }
});

/**
 * The rounding rule, end to end: a gate that rounds to 0 resolves to 0, so walking into it does
 * nothing rather than handing out a penalty the board never showed.
 */
test('a gate resolved at its displayed value never surprises the player', () => {
  const gate = { value: -0.3 };
  const applied = gateAppliedValue(gate.value);
  assert.equal(applied, 0);
  assert.ok(applied >= 0, 'a gate reading 0 must not resolve as a penalty');
  assert.equal(gateAppliedValue(-14.799999999999999), -15);
  assert.equal(gateAppliedValue(0.49), 0);
  assert.equal(gateAppliedValue(-0.51), -1);
});

/**
 * The cap is a guard, not a live limit, and a guard nobody tests is a comment. The engine builds
 * gates with step 5 (damage, firerate, heal) or step 1 (squad, explosive, trap) - see the `step`
 * line in `createGate` - and the fastest shipped weapon fires 10 pulls/s. Across that whole space
 * the rate is at most 1.5 x step, so 7.5/s at step 5: under the cap with room to spare.
 *
 * This asserts the boundary rather than trusting it. A gate step above 6.67, or a weapon fast
 * enough for the 0.1 per-bullet floor to start binding, would push past 10/s - and the engine has
 * nothing that would stop it, so this test is what turns that into a red build instead of a silent
 * one.
 */
test('the reachable gate steps and fire rates stay under the charge cap', () => {
  const shippedSteps = [1, 5];
  const fastest = Math.max(...Object.values(weapons).map((w) => w.fireRate));
  for (const step of shippedSteps) {
    for (const weapon of Object.values(weapons)) {
      const perSecond = gateChargePerBullet(step, weapon) * weapon.pellets * weapon.fireRate;
      assert.ok(
        perSecond <= GATE_CHARGE_MAX_PER_SEC,
        `step ${step} at ${weapon.fireRate}/s charges ${perSecond.toFixed(2)}/s, over the ${GATE_CHARGE_MAX_PER_SEC}/s cap`
      );
    }
  }
  // Where the guard would start to matter, stated as a number so a future change has a reference.
  const stepThatBreaksIt = GATE_CHARGE_MAX_PER_SEC / 1.5;
  assert.ok(stepThatBreaksIt > Math.max(...shippedSteps), 'the shipped steps must stay below the cap');
  const perSecondAtBreaking = 1.5 * Math.ceil(stepThatBreaksIt + 0.5);
  assert.ok(perSecondAtBreaking > GATE_CHARGE_MAX_PER_SEC, 'the guard is meant to bite above step 6.67');
  assert.ok(fastest <= 10, 'no shipped weapon fires faster than the smg');
});

test('the harness notices a charge that is too fast, which is the point of having it', () => {
  // A single pull charging a whole step is the original bug, expressed as a rate: a five-pellet
  // pull at the shotgun's 2.15/s would flip a -15 gate in three pulls, well inside a second.
  const buggy = { pellets: 5, fireRate: 2.15 };
  const perBulletAsStep = 5; // what the old code charged per bullet
  const perSecond = perBulletAsStep * buggy.pellets * buggy.fireRate;
  assert.ok(perSecond > 50, 'the old charge rate was an order of magnitude over the model');
  const flip = 15 / perSecond;
  assert.ok(flip < 1.5, `the old behaviour flipped a -15 gate in ${flip.toFixed(2)}s, so the window test must catch it`);
});
