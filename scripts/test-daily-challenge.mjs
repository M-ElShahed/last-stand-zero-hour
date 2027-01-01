import test from 'node:test';
import assert from 'node:assert/strict';

const { dailyChallenge, recordDailyRun, DAILY_REWARD_GOLD } = await import('../src/game/dailyChallenge.ts');
const days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));

test('everybody gets the same challenge on a day, and the next day is a different one', () => {
  for (let i = 0; i < days.length; i++) {
    const today = dailyChallenge(days[i]);
    assert.deepEqual(today, dailyChallenge(days[i]));
    assert.notEqual(today.twist.id, 'none');
    if (i === 0) continue;
    const before = dailyChallenge(days[i - 1]);
    assert.notEqual(today.city.id, before.city.id);
    assert.notEqual(today.twist.id, before.twist.id);
  }
  assert.equal(new Set(days.slice(0, 15).map((d) => dailyChallenge(d).city.id)).size, 15);
});

const DAILY_TARGET_WAVE = dailyChallenge(days[0]).targetWave;

test('the reward is paid once a day, and the best wave is kept', () => {
  const short = recordDailyRun(null, days[0], DAILY_TARGET_WAVE - 1);
  assert.equal(short.gold, 0);
  const won = recordDailyRun(short.record, days[0], DAILY_TARGET_WAVE + 3);
  assert.equal(won.gold, DAILY_REWARD_GOLD);
  const again = recordDailyRun(won.record, days[0], DAILY_TARGET_WAVE);
  assert.equal(again.gold, 0);
  assert.equal(again.record.best, DAILY_TARGET_WAVE + 3);
  const tomorrow = recordDailyRun(again.record, days[1], 2);
  assert.deepEqual(tomorrow.record, { date: days[1], best: 2, paid: false });
});
