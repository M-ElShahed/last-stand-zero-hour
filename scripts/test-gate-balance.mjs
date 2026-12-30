import test from 'node:test';
import assert from 'node:assert/strict';

import { loadTsGraph } from './lib-load-ts.mjs';

const {
  GATE_CHARGE_MAX_PER_SEC,
  applyBulletToGate,
  deliveredFireRate,
  isFiringGap,
  nextShotInterval,
  GATE_SQUAD_CHARGE_WEIGHT,
  gateAppliedValue,
  gateChargeCeiling,
  gateChargePerBullet,
  gateChargePerPull,
  gateChargePerSecond,
  gateFlipSeconds,
} = await import('../src/game/gateBalance.ts');

/**
 * The real weapon table, read from `src/game/data.ts` rather than copied.
 *
 * The four profiles used to be hand-written here with a comment saying they matched `data.ts`,
 * which is a claim nothing checked: change a fire rate in the game and the balance test kept
 * certifying the old number. They are derived from the shipped table now.
 */
const { mod: dataMod } = await loadTsGraph('../src/game/data.ts');
const { WEAPONS } = dataMod;

const byId = (id) => {
  const w = WEAPONS.find((x) => x.id === id);
  assert.ok(w, `the weapon table must still contain ${id}`);
  return { pellets: w.pellets, fireRate: w.fireRate };
};

const rifle = byId('ar_m4');
const shotgun = byId('sg_m870');
const smg = byId('smg_mp5');
const sniper = byId('sr_m24');

/**
 * The bug this replaces: a five-pellet shotgun charged a gate +25 in one trigger pull and flipped
 * a -15 gate green in a single frame.
 */
test('one trigger pull never charges more than one step, whatever the pellet count', () => {
  for (const weapon of [rifle, shotgun, smg, { pellets: 12, fireRate: 1 }]) {
    const perPull = gateChargePerPull(5, weapon);
    assert.ok(perPull <= 5 + 1e-9, `a pull of ${weapon.pellets} pellets charged ${perPull.toFixed(2)}, more than one step`);
  }
  const shotgunPull = gateChargePerPull(5, shotgun);
  assert.ok(shotgunPull < 15, `a single shotgun pull must not flip a -15 gate, it charged ${shotgunPull.toFixed(2)}`);
  assert.ok(5 * shotgun.pellets >= 15, 'the old flat step would have flipped the gate in one pull');
});

/**
 * The number the balance is about: a gate has to stay open long enough to be a decision. Review
 * measured the first cut at 0.17-0.52s, which is a blink, not a choice.
 *
 * The law the fix produces: charge is 1.5 gate-steps per second whatever the weapon, so a gate
 * crosses its own range in |value| / (1.5 * step) seconds. The -15 gate review measured takes
 * 2.00s; a gate that starts at 10 with step 5 takes 1.33s; a -2 squad gate at step 1 takes 1.33s.
 */
test('a -15 gate takes between 1.5 and 2.5 seconds to flip, on every weapon', () => {
  const weapons = [
    ['rifle', { pellets: 1, fireRate: 5.8 }],
    ['smg', { pellets: 1, fireRate: 10 }],
    ['shotgun', { pellets: 5, fireRate: 2.15 }],
    ['sniper', { pellets: 1, fireRate: 1.85 }],
  ];
  for (const [name, weapon] of weapons) {
    const seconds = gateFlipSeconds(-15, 5, weapon);
    assert.ok(seconds >= 1.5 - 1e-9, `${name} flipped a -15 gate in ${seconds.toFixed(2)}s, under 1.5s`);
    assert.ok(seconds <= 2.5 + 1e-9, `${name} took ${seconds.toFixed(2)}s, over 2.5s`);
  }
});

test('every gate takes |value| / (1.5 * step) seconds, so the weapon never changes the time', () => {
  // The real gates the engine builds: kind sets the step, the spawn sets the value.
  const gates = [
    ['-15 damage gate', -15, 5],
    ['10 damage gate', 10, 5],
    ['-2 squad gate', -2, 1],
    ['5 explosive gate', 5, 1],
  ];
  for (const [name, value, step] of gates) {
    const expected = Math.abs(value) / (1.5 * step);
    for (const weapon of [rifle, smg, shotgun, sniper]) {
      const seconds = gateFlipSeconds(value, step, weapon);
      assert.ok(
        Math.abs(seconds - expected) < 1e-9,
        `${name} at ${weapon.fireRate}/s took ${seconds.toFixed(2)}s, expected ${expected.toFixed(2)}s`
      );
    }
  }
  // Nothing flips faster than the shortest gate: 1.33s, not the 0.17s review measured.
  const fastest = Math.min(...gates.map(([, value, step]) => Math.abs(value) / (1.5 * step)));
  assert.ok(fastest >= 1.3, `the fastest gate flips in ${fastest.toFixed(2)}s`);
});

/**
 * Rule 1 is a ceiling, not a target: a weapon slower than 1.5 pulls/s charges less than 1.5 steps
 * per second, so it takes longer than the law above. That is what a slow weapon should do, and no
 * shipped weapon is that slow - the sniper at 1.85/s is the slowest.
 */
test('a weapon slower than 1.5 pulls/s charges slower than the reference, by design', () => {
  const slow = { pellets: 1, fireRate: 1 };
  const seconds = gateFlipSeconds(-15, 5, slow);
  assert.ok(seconds > 2.5, `a 1/s weapon should charge slowly, it took ${seconds.toFixed(2)}s`);
  assert.ok(gateChargePerPull(5, slow) <= 5 + 1e-9, 'its pull is still capped at one step');
  assert.ok(sniper.fireRate >= 1.5, 'the slowest shipped weapon is above the floor where the law holds');
});

/**
 * Review found the engine charging gates from every squadmate's bullets too, with no per-second
 * cap in between: a rifle with four squadmates charged 22.5/s and flipped a -15 gate in 0.67s
 * while this file's rate function claimed 10/s. The engine now calls the same per-bullet function,
 * so the only way that holds is squad bullets charging nothing.
 */
test('squad bullets do not charge gates, so the rate function is the whole charge', () => {
  assert.equal(GATE_SQUAD_CHARGE_WEIGHT, 0);
  for (const weapon of [rifle, shotgun, smg]) {
    assert.equal(gateChargePerBullet(5, { ...weapon, squad: true }), 0, `${weapon.pellets}/${weapon.fireRate} squad bullet charged a gate`);
    assert.equal(gateChargePerPull(5, { ...weapon, squad: true }), 0);
  }
  for (const squad of [1, 4, 9]) {
    assert.equal(
      gateChargePerSecond(5, rifle, squad),
      gateChargePerSecond(5, rifle, 0),
      `${squad} squadmates changed the charge rate the engine can actually deliver`
    );
  }
  // The floor that keeps a fast weapon charging must not resurrect a bullet weighted out of it.
  assert.equal(gateChargePerBullet(1, { pellets: 1, fireRate: 40, squad: true }), 0);
});

/**
 * What the engine actually accumulates, which is not what `gateChargePerSecond` returns: the engine
 * calls `gateChargePerBullet` once per bullet, hero and squad alike, and nothing caps a second in
 * between. Counting the bullets here is the point - the earlier version of this file asked
 * `gateChargePerSecond` whether it respected the cap it applies itself, which cannot fail, and that
 * is why it passed while the game charged 22.5/s.
 */
function engineChargePerSecond(step, fire, squadCount = 0) {
  const bulletsPerPull = fire.pellets;
  const hero = gateChargePerBullet(step, fire) * bulletsPerPull * fire.fireRate;
  const squad = gateChargePerBullet(step, { ...fire, squad: true }) * bulletsPerPull * fire.fireRate * squadCount;
  return hero + squad;
}

test('the engine path, counted bullet by bullet, respects the cap for every weapon and squad size', () => {
  for (const weapon of [rifle, smg, shotgun, sniper]) {
    for (const squad of [0, 1, 2, 4]) {
      const rate = engineChargePerSecond(5, weapon, squad);
      assert.ok(
        rate <= GATE_CHARGE_MAX_PER_SEC + 1e-9,
        `${weapon.fireRate}/s with ${squad} squadmates charges ${rate.toFixed(2)}/s through the engine path`
      );
      assert.ok(
        Math.abs(rate - gateChargePerSecond(5, weapon, squad)) < 1e-9,
        'the engine path and the rate function must agree, or the tests describe a game nobody plays'
      );
      const seconds = 15 / rate;
      assert.ok(seconds >= 1.5 - 1e-9, `a -15 gate flips in ${seconds.toFixed(2)}s through the engine path`);
    }
  }
  // The step-1 gates too: squad -2, explosive and trap -5.
  for (const [value, step] of [[-2, 1], [5, 1]]) {
    for (const squad of [0, 4]) {
      const seconds = Math.abs(value) / engineChargePerSecond(step, smg, squad);
      assert.ok(seconds >= 1.3 - 1e-9, `a ${value} gate at step ${step} flipped in ${seconds.toFixed(2)}s with ${squad} squadmates`);
    }
  }
});

test('no weapon out-charges the cap, and the cap is a guard rather than a live limit', () => {
  for (const weapon of [rifle, smg, { pellets: 1, fireRate: 40 }, { pellets: 8, fireRate: 3 }]) {
    const rate = gateChargePerSecond(5, weapon);
    assert.ok(rate <= GATE_CHARGE_MAX_PER_SEC + 1e-9, `${weapon.fireRate}/s charged ${rate}/s`);
  }
  assert.ok(
    gateChargePerSecond(5, rifle) < GATE_CHARGE_MAX_PER_SEC,
    'the hero alone should not reach the cap, or the cap is doing work the charge model should own'
  );
});

/**
 * The rate the engine passes is the rate it delivers, so the charge per second must be 1.5 steps
 * whatever that rate is - including the ~30/s a 60fps frame actually delivers when the buffs ask
 * for 42.9/s. If this ever depends on the requested rate instead, a buffed gate charges slow.
 */
test('the charge per second is 1.5 steps at any delivered rate', () => {
  for (const delivered of [1.85, 5.8, 10, 30, 42.9, 60]) {
    for (const pellets of [1, 2, 5]) {
      const rate = gateChargePerSecond(5, { pellets, fireRate: delivered });
      assert.ok(Math.abs(rate - 7.5) < 1e-9, `delivering ${delivered}/s with ${pellets} pellets charged ${rate}/s, expected 7.5/s`);
    }
  }
});

test('a faster weapon does not charge a gate faster than a normal one', () => {
  const normal = gateChargePerSecond(5, rifle);
  const fast = gateChargePerSecond(5, { pellets: 1, fireRate: 30 });
  assert.ok(Math.abs(fast - normal) < 1e-9, `a 30/s weapon charged ${fast}/s against the reference ${normal}/s`);
});

/**
 * The engine fires faster than the weapon's base rate under a fire-rate buff or Overdrive, and it
 * passes the rate it is actually firing, so the pull gets smaller and the second stays the same.
 */
test('a fire-rate buff shortens the pull, not the second', () => {
  for (const boost of [1.65, 1.9, 2.6]) {
    const buffed = { pellets: 1, fireRate: rifle.fireRate * boost };
    const rate = gateChargePerSecond(5, buffed);
    assert.ok(
      Math.abs(rate - gateChargePerSecond(5, rifle)) < 1e-9,
      `at ${boost}x fire rate the gate charged ${rate}/s instead of the reference`
    );
    assert.ok(gateFlipSeconds(-15, 5, buffed) >= 1.5 - 1e-9, 'a buff must not flip a gate inside the window');
  }
});

/**
 * A per-bullet floor used to exist so a bullet always charged something. It was an inflator: under a
 * stacked fire-rate buff the pull shrinks, and a minimum per bullet then charged more than the pull
 * was worth - review measured 10 steps/s on an smg with Tarek's ultimate, Overdrive and a 1.65x
 * fire-rate buff, and a -15 gate flipping in 1.50s. The floor is gone, and this is the test that
 * keeps it gone: the charge is the pull split across the pellets, never more.
 */
test('a very fast weapon charges less per bullet, never a floor that inflates it', () => {
  const absurd = gateChargePerBullet(5, { pellets: 400, fireRate: 400 });
  const pull = gateChargePerPull(5, { pellets: 400, fireRate: 400 });
  assert.ok(absurd > 0, 'a bullet still charges something');
  assert.ok(absurd <= pull / 400 + 1e-12, `a bullet charged ${absurd}, more than its share ${pull / 400}`);
  // The stack review measured: 10 pulls/s, x1.65 fire rate, x2.6 ultimate, x1.9 Overdrive, and
  // Overdrive's two pellets. It must not charge more than 1.5 steps a second.
  const stacked = { pellets: 2, fireRate: 10 * 1.65 * 2.6 * 1.9 };
  const perSecond = gateChargePerBullet(5, stacked) * stacked.pellets * stacked.fireRate;
  assert.ok(perSecond <= 7.5 + 1e-9, `the stacked buff charged ${perSecond.toFixed(2)}/s, over the reference 7.5/s`);
});

test('missing or broken weapon numbers do not produce a zero or negative charge', () => {
  for (const fire of [{ pellets: 0, fireRate: 6 }, { pellets: 5, fireRate: 0 }, { pellets: NaN, fireRate: NaN }]) {
    const charge = gateChargePerBullet(5, fire);
    assert.ok(Number.isFinite(charge) && charge > 0, `charge must stay positive for ${JSON.stringify(fire)}`);
  }
});

/**
 * The board rounds its label, so the gate has to be resolved at the number it showed. Review
 * found a gate reading "0" in green that still fired TRAP JAM, because activation read the raw
 * -0.3. This function is the single place both the label and the effect take their number from.
 */
test('a gate resolves at the value it displays', () => {
  assert.equal(gateAppliedValue(-14.799999999999999), -15);
  assert.equal(gateAppliedValue(-0.3), 0, 'a gate reading 0 must resolve to 0, not to -0');
  assert.equal(Object.is(gateAppliedValue(-0.3), -0), false, 'a negative zero would pass a >= 0 test and fail a < 0 test');
  assert.equal(gateAppliedValue(-0.6), -1);
  assert.equal(gateAppliedValue(-1.3), -1);
  assert.equal(gateAppliedValue(1.5), 2);
  assert.equal(gateAppliedValue(0), 0);
  assert.equal(gateAppliedValue(NaN), 0, 'a broken value must not become NaN damage');
});

/**
 * The pause case review found before it shipped: a jam, an empty lane or the run ending leaves a
 * gap of a second or more. Folded into the moving average, that gap tells the next bullet the gun
 * fires once every two seconds, and the bullet charges a whole step.
 */
test('a pause is not a firing rate, so it restarts the measurement instead of inflating a bullet', () => {
  const rof = 42.9;
  // A 2s gap - a TRAP JAM, or the lane going quiet - is not firing.
  assert.equal(isFiringGap(2.0, rof), false);
  assert.equal(nextShotInterval(0.023, 2.0, rof), 0, 'a pause must reset the average, not feed it');
  assert.equal(deliveredFireRate(rof, 0), rof, 'after a pause the gun is measured against what it asks for');
  // And a normal gap between shots is firing.
  assert.equal(isFiringGap(1 / 30, rof), true);
  const averaged = nextShotInterval(1 / 30, 1 / 30, rof);
  assert.ok(Math.abs(averaged - 1 / 30) < 1e-9);
  assert.ok(Math.abs(deliveredFireRate(rof, averaged) - 30) < 1e-9, 'a 60fps gun delivering 30/s must report 30/s');
  // The bullet that follows a pause charges a share of a step, never a whole one.
  const perPull = gateChargePerPull(5, { pellets: 1, fireRate: deliveredFireRate(rof, 0) });
  assert.ok(perPull < 1, `the first bullet after a pause charged ${perPull}, a whole step`);
});

test('the charge ceiling keeps a squad gate from growing like a damage gate', () => {
  assert.equal(gateChargeCeiling('squad'), 2);
  assert.equal(gateChargeCeiling('damage'), 30);
  assert.equal(gateChargeCeiling('heal'), 30);
});

// --- the extraction, and the two numbers that had no coverage --------------------------------

test('a bullet landing on a gate clamps at that gate ceiling and says so', () => {
  const nearCeiling = applyBulletToGate({ step: 5, kind: 'damage', value: 29, pellets: 1, fireRate: rifle.fireRate, squad: false });
  assert.equal(nearCeiling.value, gateChargeCeiling('damage'), 'the value must clamp at the ceiling');
  assert.ok(nearCeiling.charge > 0, 'the bullet still delivered charge');
  assert.equal(nearCeiling.changed, true, 'the value moved from 29 to the ceiling');

  const atCeiling = applyBulletToGate({ step: 5, kind: 'damage', value: 30, pellets: 1, fireRate: rifle.fireRate, squad: false });
  assert.equal(atCeiling.value, 30);
  assert.equal(atCeiling.changed, false, 'a bullet on a full gate must not pretend to move it');

  const squadBullet = applyBulletToGate({ step: 5, kind: 'squad', value: 0, pellets: 1, fireRate: rifle.fireRate, squad: true });
  assert.equal(squadBullet.charge, 0, 'squad bullets come back at weight 0');
  assert.equal(squadBullet.value, 0);
  assert.equal(squadBullet.changed, false);
  assert.equal(GATE_SQUAD_CHARGE_WEIGHT, 0, 'and that weight is the reason');

  // A gate whose value has gone non-finite must not propagate the NaN into the charge.
  const brokenValue = applyBulletToGate({ step: 5, kind: 'damage', value: Number.NaN, pellets: 1, fireRate: rifle.fireRate, squad: false });
  assert.ok(Number.isFinite(brokenValue.value), `a broken gate value produced ${brokenValue.value}`);
  assert.equal(brokenValue.changed, true);
});

test('the delivered rate is capped by the interval the gun actually fired at, on every real weapon', () => {
  for (const id of ['ar_m4', 'smg_mp5', 'sg_m870', 'sr_m24']) {
    const w = byId(id);
    const atRate = deliveredFireRate(w.fireRate, 1 / w.fireRate);
    assert.ok(
      Math.abs(atRate - w.fireRate) < 1e-9,
      `${id}: firing at its own rate must deliver that rate, got ${atRate} for ${w.fireRate}`
    );
    const slower = deliveredFireRate(w.fireRate, 1 / w.fireRate + 0.1);
    assert.ok(slower < w.fireRate, `${id}: a slower shot interval must deliver less`);
    const faster = deliveredFireRate(w.fireRate, 1 / (w.fireRate * 2));
    assert.ok(faster <= w.fireRate + 1e-9, `${id}: a buff cannot deliver more than was asked for`);
    assert.equal(deliveredFireRate(w.fireRate, 0), w.fireRate, `${id}: no measurement yet means the asked rate`);
    assert.equal(
      deliveredFireRate(w.fireRate, 1 / (w.fireRate * 30)),
      w.fireRate,
      `${id}: a measured interval far faster than the request cannot raise it`
    );
    assert.equal(deliveredFireRate(0, 0), 1, `${id}: a nonsense request falls back to one shot a second`);
  }
});

test('no real weapon reaches the charge cap, and nothing can climb over it', () => {
  for (const id of ['ar_m4', 'smg_mp5', 'sg_m870', 'sr_m24']) {
    const w = byId(id);
    for (const squad of [0, 1, 2, 3, 4]) {
      const rate = gateChargePerSecond(5, w, squad);
      assert.ok(
        rate <= GATE_CHARGE_MAX_PER_SEC + 1e-9,
        `${id} with ${squad} squad: ${rate.toFixed(2)}/s is above the cap`
      );
    }
  }
  // The rate is deliberately flat in fire rate - a faster gun charges less per bullet - so the cap
  // is a guard rather than a number anything reaches. It still has to hold for absurd inputs.
  for (const step of [5, 50, 500]) {
    for (const fireRate of [1, 60, 600]) {
      const rate = gateChargePerSecond(step, { pellets: 12, fireRate }, 8);
      assert.ok(rate <= GATE_CHARGE_MAX_PER_SEC + 1e-9, `step ${step} at ${fireRate}/s produced ${rate}/s`);
    }
  }
});
