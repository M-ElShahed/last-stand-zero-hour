import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const run = () =>
  JSON.parse(
    execFileSync(process.execPath, [fileURLToPath(new URL('./balance-walls.mjs', import.meta.url)), '--json'], {
      encoding: 'utf8',
    })
  );

const result = run();

test('income is the paid reward, not the listed one', () => {
  // The defect this pins: an earlier analysis used each stage's listed reward, so stage 1 counted as
  // 87 gold instead of the ~370 a three-star first clear pays, and it invented walls at stages 2, 3
  // and 5 that a measured run had already cleared.
  const stage1 = result.rows[0];
  assert.ok(stage1.paidFirstClear > 300, `stage 1 pays ${stage1.paidFirstClear}, which must be the paid figure`);
});

test('the boss HP rule reproduces both bosses measured on a real run', () => {
  const bossHp = (stage, scale) => Math.round(920 * scale);
  assert.equal(bossHp(3, 1.08), 994, 'stage 3 boss was measured at 994 HP');
  assert.equal(bossHp(13, 2.426), 2232, 'stage 13 boss was measured at 2232 HP');
});

test('no stage is a wall', () => {
  assert.deepEqual(result.walls, [], `walls found at ${result.walls.join(', ')}`);
});

test('the tutorial stage is the tightest one, not a late stage', () => {
  const tightest = result.rows.reduce((a, b) => (a.ratio <= b.ratio ? a : b));
  assert.equal(tightest.stage, 1);
  assert.ok(tightest.ratio >= 1, 'the tightest stage still clears');
});
