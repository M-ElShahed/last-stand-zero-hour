import test from 'node:test';
import assert from 'node:assert/strict';

const {
  GATE_CHARGE_MIN_PER_BULLET,
  GATE_CHARGE_REFERENCE_FIRE_RATE,
  GATE_SQUAD_CHARGE_WEIGHT,
  gateChargeCeiling,
  gateChargePerBullet,
  gateChargePerPull,
  gateChargePerSecond,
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
    const perPull = gateChargePerPull(5, weapon) * (weapon.squad ? GATE_SQUAD_CHARGE_WEIGHT : 1);
    assert.ok(perPull <= 5 + 1e-9, `a pull of ${weapon.pellets} pellets charged ${perPull.toFixed(2)}, more than one step`);
  }
  const shotgunPull = gateChargePerPull(5, shotgun);
  assert.ok(shotgunPull < 15, `a single shotgun pull must not flip a -15 gate, it charged ${shotgunPull.toFixed(2)}`);
  assert.ok(5 * shotgun.pellets >= 15, 'the old flat step would have flipped the gate in one pull');
});

test('a fast weapon cannot out-charge a normal one', () => {
  const normal = gateChargePerSecond(5, rifle);
  const fast = gateChargePerSecond(5, { pellets: 1, fireRate: 30 });
  assert.ok(Math.abs(fast - normal) < 1e-9, `a 30/s weapon must charge like the 6/s reference, got ${fast}`);
  assert.equal(gateChargePerSecond(5, rifle), 5 * GATE_CHARGE_REFERENCE_FIRE_RATE, 'the reference weapon charges step x reference per second');
});

test('below the reference rate the charge follows the real fire rate', () => {
  const slow = gateChargePerSecond(5, shotgun);
  assert.ok(slow < gateChargePerSecond(5, rifle), 'a slower weapon charges a gate more slowly');
  assert.ok(Math.abs(slow - 5 * shotgun.fireRate) < 1e-9, 'and it charges exactly step per pull');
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
