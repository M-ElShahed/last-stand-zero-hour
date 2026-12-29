import test from 'node:test';
import assert from 'node:assert/strict';

const {
  GATE_CHARGE_MAX_PER_SEC,
  GATE_CHARGE_MIN_PER_BULLET,
  GATE_SQUAD_CHARGE_WEIGHT,
  gateChargeCeiling,
  gateChargePerBullet,
  gateChargePerPull,
  gateChargePerSecond,
  gateFlipSeconds,
} = await import('../src/game/gateBalance.ts');

const rifle = { pellets: 1, fireRate: 6 };
const shotgun = { pellets: 5, fireRate: 1.2 };
const smg = { pellets: 1, fireRate: 12 };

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
 */
test('a -15 gate takes between 1.5 and 2.5 seconds to flip, across weapons and squad sizes', () => {
  const cases = [
    ['rifle', rifle, 0],
    ['rifle with a full squad', rifle, 4],
    ['shotgun', shotgun, 0],
    ['shotgun with a full squad', shotgun, 4],
    ['smg', smg, 0],
    ['smg with a full squad', smg, 4],
  ];
  for (const [name, weapon, squad] of cases) {
    const seconds = gateFlipSeconds(-15, 5, weapon, squad);
    assert.ok(seconds >= 1.5 - 1e-9, `${name} flipped a -15 gate in ${seconds.toFixed(2)}s, under 1.5s`);
    assert.ok(seconds <= 2.5 + 1e-9, `${name} took ${seconds.toFixed(2)}s, over 2.5s`);
  }
});

test('no weapon and squad combination out-charges the cap', () => {
  for (const weapon of [rifle, smg, { pellets: 1, fireRate: 40 }]) {
    for (const squad of [0, 4, 9]) {
      const rate = gateChargePerSecond(5, weapon, squad);
      assert.ok(rate <= GATE_CHARGE_MAX_PER_SEC + 1e-9, `${weapon.fireRate}/s with ${squad} squad charged ${rate}/s`);
    }
  }
});

test('a faster weapon does not charge a gate faster than a normal one', () => {
  const normal = gateChargePerSecond(5, rifle);
  const fast = gateChargePerSecond(5, { pellets: 1, fireRate: 30 });
  assert.ok(Math.abs(fast - normal) < 1e-9, `a 30/s weapon charged ${fast}/s against the reference ${normal}/s`);
});

test('squad bullets charge at half weight and a bullet always charges something', () => {
  const player = gateChargePerPull(5, rifle);
  const squad = gateChargePerPull(5, { ...rifle, squad: true });
  assert.equal(squad, player * GATE_SQUAD_CHARGE_WEIGHT, 'a squad pull charges half of the player pull');
  const absurd = gateChargePerBullet(5, { pellets: 400, fireRate: 400 });
  assert.equal(absurd, GATE_CHARGE_MIN_PER_BULLET, 'a very fast, very wide weapon still charges the floor');
});

test('missing or broken weapon numbers do not produce a zero or negative charge', () => {
  for (const fire of [{ pellets: 0, fireRate: 6 }, { pellets: 5, fireRate: 0 }, { pellets: NaN, fireRate: NaN }]) {
    const charge = gateChargePerBullet(5, fire);
    assert.ok(Number.isFinite(charge) && charge > 0, `charge must stay positive for ${JSON.stringify(fire)}`);
  }
});

test('the charge ceiling keeps a squad gate from growing like a damage gate', () => {
  assert.equal(gateChargeCeiling('squad'), 2);
  assert.equal(gateChargeCeiling('damage'), 30);
  assert.equal(gateChargeCeiling('heal'), 30);
});
