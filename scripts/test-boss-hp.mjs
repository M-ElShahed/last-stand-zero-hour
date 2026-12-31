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
 * It stops being the reference the day the balance curve lands in `#80ب`; at that point the
 * expected numbers come from the decision, not from history, and this copy is deleted.
 */
function beforeExtraction({ stage, runMode, wave }) {
  const stageScale = stage ? stage.zombieHpScale : 1;
  const waveScale = runMode === 'endless' ? Math.pow(1.12, wave - 1) : 1;
  const totalHpScale = stageScale * waveScale;
  const isLiberation = Boolean(stage?.isChapterBoss && stage.stage === 5 && runMode === 'campaign');
  const bossMult = stage && !stage.isChapterBoss && runMode === 'campaign' ? 0.5 : 1.0;
  const baseHp = isLiberation ? LIBERATION : 920 * bossMult;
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

test('a chapter boss outside stage 5 keeps the full base HP instead of the sector half', () => {
  // The bug this guards: `isChapterBoss` and "the liberation boss's own base HP" are two questions,
  // and answering the second with the first halved every chapter boss after stage 5.
  const later = data.STAGES.filter((s) => s.isChapterBoss && s.stage !== 5);
  assert.ok(later.length > 0, 'the chapter has more than one chapter boss');
  for (const stage of later) {
    const hp = after({ stage, runMode: 'campaign', wave: 1 });
    assert.equal(
      hp,
      Math.round(920 * stage.zombieHpScale),
      `stage ${stage.stage} is a chapter boss, so it pays full base HP, not the sector half`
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

test('a mini-boss is a 15 to 20 second fight for a typical account, wherever it appears', () => {
  for (const [minute, dps] of TYPICAL_DPS_AT_CHECKPOINT) {
    const wave = Math.floor((minute * 60) / 20) + 1;
    const hp = bossHp.bossMaxHp({ wave, runMode: 'endless', kind: 'mini' });
    const seconds = hp / dps;
    assert.ok(
      seconds >= 15 && seconds <= 20,
      `minute ${minute} (wave ${wave}): ${hp} HP at ${dps} dps is ${seconds.toFixed(1)}s, outside 15-20s`
    );
  }
});

test('the mini-boss curve rises with the wave but nowhere near the exponential', () => {
  const first = bossHp.miniBossMaxHp(7);
  const last = bossHp.miniBossMaxHp(43);
  assert.equal(first, 3745);
  assert.equal(last, 11899);
  // The wave curve grows 59x over the same span; the mini-boss grows about 3.2x, which is what the
  // player's own damage does across a run.
  const ratio = last / first;
  assert.ok(ratio > 3 && ratio < 3.5, `the curve should grow about 3.2x, not ${ratio.toFixed(1)}x`);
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
