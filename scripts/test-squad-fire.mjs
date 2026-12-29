import test from 'node:test';
import assert from 'node:assert/strict';

const { SQUAD_MAX_OFFSET_RAD, SQUAD_SPREAD_RAD, squadAimOffset, squadAimOffsets } = await import(
  '../src/game/squadFire.ts'
);

/**
 * The bug: every squadmate fired along the hero's exact angle, so four bullets sat on one line and
 * read as a single thick bullet.
 */
test('no two squadmates fire along the same line', () => {
  for (const count of [2, 3, 4]) {
    const offsets = squadAimOffsets(count);
    assert.equal(new Set(offsets).size, count, `a squad of ${count} must not share an aim angle`);
    // An odd squad has a centre slot, which is the hero's line; what must not happen is two
    // squadmates sharing an angle.
    if (count % 2 === 0) {
      assert.equal(offsets.includes(0), false, 'an even squad never fires down the hero line');
    }
  }
});

test('the spread is symmetric around the hero aim', () => {
  const offsets = squadAimOffsets(4);
  const sum = offsets.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum) < 1e-9, `the offsets must balance around zero, they summed to ${sum}`);
  assert.ok(offsets[0] < 0 && offsets[offsets.length - 1] > 0, 'the squad covers both sides');
});

test('the spread stays inside the cap however big the squad gets', () => {
  for (const count of [1, 2, 5, 12]) {
    for (const offset of squadAimOffsets(count)) {
      assert.ok(Math.abs(offset) <= SQUAD_MAX_OFFSET_RAD + 1e-9, `offset ${offset} exceeded the cap`);
    }
  }
  assert.ok(SQUAD_MAX_OFFSET_RAD < SQUAD_SPREAD_RAD, 'the cap is tighter than the full spread');
});

test('nonsense inputs aim straight rather than throwing', () => {
  assert.equal(squadAimOffset(0, 0), 0);
  assert.deepEqual(squadAimOffsets(0), []);
  assert.equal(squadAimOffset(NaN, 4), 0);
  assert.ok(Number.isFinite(squadAimOffset(0, 4, NaN)));
});
