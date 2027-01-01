import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsGraph } from './lib-load-ts.mjs';

const { mod: bossHp } = await loadTsGraph('../src/game/engine/bossHp.ts');
const { mod: phases } = await loadTsGraph('../src/game/bossPhases.ts');
const { mod: data } = await loadTsGraph('../src/game/data.ts');

const LIBERATION = phases.LIBERATION_BOSS_BASE_HP;

/**
 * The expression `buildZombieEntity` carried inline before the extraction, copied here from
 * `f964123` on purpose: this test exists to prove the move to `bossHp.ts` changed no number, and a
 * copy that reads the new function could only agree with itself.
 *
 * One number has moved since, on the owner's word of 1 January: a sector boss pays the full base and
 * not half, because it died in one to four seconds.
 *
 * It stops being the reference the day the balance curve lands in `#80ب`; at that point the
 * expected numbers come from the decision, not from history, and this copy is deleted.
 */
function beforeExtraction({ stage, runMode, wave }) {
  const stageScale = stage ? stage.zombieHpScale : 1;
  const waveScale = runMode === 'endless' ? Math.pow(1.12, wave - 1) : 1;
  const totalHpScale = stageScale * waveScale;
  const isLiberation = Boolean(stage?.isChapterBoss && stage.stage === 5 && runMode === 'campaign');
  const baseHp = isLiberation ? LIBERATION : 920;
  return Math.round(baseHp * totalHpScale);
}

const after = ({ stage, runMode, wave }) => bossHp.bossHpForStage(stage, runMode, wave, LIBERATION);

test('the extracted boss HP matches the inline expression on every real stage and wave', () => {
  const stages = [null, ...data.STAGES];
  const waves = Array.from({ length: 150 }, (_, i) => i + 1);
  let checked = 0;
  for (const stage of stages) {
    for (const runMode of ['campaign', 'endless']) {
      for (const wave of waves) {
        const input = { stage, runMode, wave };
        const want = beforeExtraction(input);
        const got = after(input);
        assert.equal(
          got,
          want,
          `stage ${stage ? stage.stage : 'none'} (${runMode}) wave ${wave}: was ${want}, now ${got}`
        );
        checked++;
      }
    }
  }
  assert.ok(checked >= 448, `expected at least 448 combinations, checked ${checked}`);
});

test('a chapter boss outside stage 5 pays the full base HP, and stage 5 its own', () => {
  // The bug this guards: `isChapterBoss` and "the liberation boss's own base HP" are two questions,
  // and answering the second with the first halved every chapter boss after stage 5.
  const later = data.STAGES.filter((s) => s.isChapterBoss && s.stage !== 5);
  assert.ok(later.length > 0, 'the chapter has more than one chapter boss');
  for (const stage of later) {
    const hp = after({ stage, runMode: 'campaign', wave: 1 });
    assert.equal(
      hp,
      Math.round(920 * stage.zombieHpScale),
      `stage ${stage.stage} is a chapter boss, so it pays full base HP`
    );
  }
  const liberation = data.STAGES.find((s) => s.stage === 5);
  assert.equal(
    after({ stage: liberation, runMode: 'campaign', wave: 1 }),
    Math.round(LIBERATION * liberation.zombieHpScale),
    'stage 5 pays the liberation base HP, scaled by the stage'
  );
});

test('the engine asks the mapping for its boss HP instead of building the inputs itself', async () => {
  // The last bug was a call site that passed one flag where the formula needed two, so the wiring
  // is part of what this guards: the engine hands the stage row over and takes what comes back.
  const engine = await readFile(new URL('../src/game/engine/EnemySystem.ts', import.meta.url), 'utf8');
  assert.match(
    engine,
    /bossTotalHp = bossHpForStage\(stage, runMode, wave, LIBERATION_BOSS_BASE_HP, bossKind\)/,
    'the boss branch must call bossHpForStage with the stage row itself, and hand it the kind'
  );
  assert.doesNotMatch(
    engine,
    /bossMaxHp\(\{/,
    'the engine must not build the formula inputs itself, which is how the flags got collapsed'
  );
});

/**
 * The mini-boss curve, which no longer follows the wave.
 *
 * The owner chose the typical account over keeping the exponential curve and redefining the target
 * (#1686). These numbers are that decision: at every checkpoint a typical account spends 15 to 20
 * seconds on a mini-boss.
 *
 * The damage figures below are the model the choice was made against - an M4 at level 4, tier-1
 * attachments, a squad going from none to three, and the damage gates taken on the way. They are
 * copied here on purpose rather than imported from `ttk-sim.mjs`, so that changing the harness model
 * cannot quietly move the game's numbers: if the model changes, this test is where the difference has
 * to be argued.
 *
 * `ttk-sim.mjs` is the exact instrument - it walks the phase floors, which add about a tenth of a
 * second. This is the decision's arithmetic without them.
 */
const TYPICAL_DPS_AT_CHECKPOINT = [
  [2, 214],
  [4, 333],
  [6, 333],
  [8, 474],
  [12, 529],
  [14, 681],
];

const ttkAt = (minute, dps) => {
  const wave = Math.floor((minute * 60) / 20) + 1;
  return bossHp.bossMaxHp({ wave, runMode: 'endless', kind: 'mini' }) / dps;
};

/**
 * The numbers the owner chose, at the checkpoints he was shown.
 *
 * He was given three curves with real kill times on 31 December and picked the third, so this is the
 * assertion that matters most: not that the function has the shape someone intended, but that the fight
 * lasts the length he was told it would. A curve implemented correctly and landing at 22 seconds at
 * minute fourteen is a failure, and only a checkpoint test says so.
 */
test('the mini-boss dies in the time the owner was shown: 8.5 / 16.0 / 16.0 at minutes 2 / 8 / 14', () => {
  const chosen = [
    [2, 214, 8.5],
    [8, 474, 16.0],
    [14, 681, 16.0],
  ];
  for (const [minute, dps, want] of chosen) {
    const seconds = ttkAt(minute, dps);
    assert.ok(
      Math.abs(seconds - want) < 0.15,
      `minute ${minute}: ${seconds.toFixed(2)}s against the ${want}s he was shown`
    );
  }
});

test('a mini-boss from the end of the hold on is a 15 to 20 second fight for a typical account', () => {
  // Minutes two and four are the opening, and his choice was that they do not change - so they are
  // judged by the wave curve they keep, not by a band he did not set for them.
  for (const [minute, dps] of TYPICAL_DPS_AT_CHECKPOINT.filter(([m]) => m > 4)) {
    const wave = Math.floor((minute * 60) / 20) + 1;
    const hp = bossHp.bossMaxHp({ wave, runMode: 'endless', kind: 'mini' });
    const seconds = hp / dps;
    assert.ok(
      seconds >= 15 && seconds <= 20,
      `minute ${minute} (wave ${wave}): ${hp} HP at ${dps} dps is ${seconds.toFixed(1)}s, outside 15-20s`
    );
  }
});

test('the opening is untouched: the first mini-bosses keep the wave curve exactly', () => {
  for (let wave = bossHp.MINI_BOSS_HP_FIRST_WAVE; wave <= bossHp.MINI_BOSS_HOLD_TO_WAVE; wave += 1) {
    const waveCurve = Math.round(bossHp.BOSS_BASE_HP * Math.pow(bossHp.ENDLESS_WAVE_HP_GROWTH, wave - 1));
    assert.equal(
      bossHp.miniBossMaxHp(wave),
      waveCurve,
      `wave ${wave} is inside the hold, so it must be the wave curve to the HP`
    );
  }
});

test('the mini-boss curve is continuous at its joints and nowhere near the exponential', () => {
  assert.equal(bossHp.miniBossMaxHp(7), 1816);
  assert.equal(bossHp.miniBossMaxHp(bossHp.MINI_BOSS_HOLD_TO_WAVE), 3584);
  assert.equal(bossHp.miniBossMaxHp(bossHp.MINI_BOSS_RAMP_TO_WAVE), 7584);
  assert.equal(bossHp.miniBossMaxHp(bossHp.MINI_BOSS_END_WAVE), 10896);

  // The wave curve grows 59x over the same span; this one grows 6x, which is close to what the player's
  // own damage does across a run.
  const ratio = bossHp.miniBossMaxHp(43) / bossHp.miniBossMaxHp(7);
  assert.ok(ratio > 5.5 && ratio < 6.5, `the curve should grow about 6x, not ${ratio.toFixed(1)}x`);

  // A jump at a joint would be a step the player feels as a wall, so the segments have to meet.
  for (const joint of [bossHp.MINI_BOSS_HOLD_TO_WAVE, bossHp.MINI_BOSS_RAMP_TO_WAVE]) {
    const before = bossHp.miniBossMaxHp(joint);
    const after = bossHp.miniBossMaxHp(joint + 1);
    assert.ok(after > before, `wave ${joint + 1} must be worth more than wave ${joint}`);
    assert.ok(after / before < 1.1, `the step at wave ${joint + 1} is ${((after / before - 1) * 100).toFixed(1)}%, which is a wall`);
  }

  for (let wave = 8; wave <= 60; wave += 1) {
    assert.ok(bossHp.miniBossMaxHp(wave) > bossHp.miniBossMaxHp(wave - 1), 'and it must never go backwards');
  }
});

test('a main boss and every campaign boss keep the wave curve', () => {
  for (const kind of [undefined, 'main']) {
    for (const wave of [7, 25, 43]) {
      const withKind = bossHp.bossMaxHp({ wave, runMode: 'endless', kind });
      const before = bossHp.bossMaxHp({ wave, runMode: 'endless' });
      assert.equal(withKind, before, `wave ${wave}: kind ${kind} must not change the main boss`);
    }
  }
  // And the mini curve must not leak into a campaign, even if a caller passes the kind by mistake.
  const stage = data.STAGES[0];
  assert.equal(
    bossHp.bossHpForStage(stage, 'campaign', 1, LIBERATION, 'mini'),
    bossHp.bossHpForStage(stage, 'campaign', 1, LIBERATION),
    'a campaign boss is a campaign boss whatever the kind says'
  );
});

test('the engine gives the spawn its kind, because the HP is decided there', async () => {
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  assert.ok(
    engine.includes("this.spawnZombie('boss', 0, -42, event.kind)"),
    'the endless spawn must hand the kind over before the entity is built'
  );
  assert.ok(engine.includes('bossKind,') , 'and pass it into buildZombieEntity');
  const enemy = await readFile(new URL('../src/game/engine/EnemySystem.ts', import.meta.url), 'utf8');
  assert.ok(
    enemy.includes('bossHpForStage(stage, runMode, wave, LIBERATION_BOSS_BASE_HP, bossKind)'),
    'the kind must reach the HP function'
  );
});
